"""Load the reviewed Python inventory without importing consumer code."""

from __future__ import annotations

import ast
import re
import tokenize
from dataclasses import dataclass, field
from pathlib import Path

from . import gate
from .depcruise import Edge, Graph
from .model import ConfigError, Node, PythonPolicy, SliceMap, glob_regex
from .wire import VENDOR_DIR

Location = tuple[str, str]  # file, symbol (empty symbol denotes the module)


COMPREHENSIONS = (ast.ListComp, ast.SetComp, ast.DictComp, ast.GeneratorExp)
SCOPES = (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef, ast.Lambda, *COMPREHENSIONS)


def comprehension_body(scope: ast.ListComp | ast.SetComp | ast.DictComp | ast.GeneratorExp):
    """The outermost iterable runs in the enclosing scope, before any target binds."""
    first, *rest = scope.generators
    yield first.target
    yield from first.ifs
    yield from rest
    if isinstance(scope, ast.DictComp):
        yield scope.key
        yield scope.value
    else:
        yield scope.elt


def _header(node: ast.FunctionDef | ast.AsyncFunctionDef | ast.ClassDef | ast.Lambda):
    """Defaults, annotations, bases and decorators belong to the defining scope."""
    if not isinstance(node, ast.Lambda):
        yield from node.decorator_list
        yield from getattr(node, 'type_params', ())
    if isinstance(node, ast.ClassDef):
        yield from node.bases
        yield from node.keywords
        return
    if not isinstance(node, ast.Lambda) and node.returns:
        yield node.returns
    for child in ast.iter_child_nodes(node.args):
        if isinstance(child, ast.arg):
            if child.annotation:
                yield child.annotation
        else:
            yield child


def _walrus_targets(node: ast.AST):
    # A comprehension binds assignment expressions in the surrounding scope.
    if isinstance(node, ast.NamedExpr):
        yield node.target
    if not isinstance(node, ast.Lambda):
        for child in ast.iter_child_nodes(node):
            yield from _walrus_targets(child)


def scope_nodes(scope: ast.AST):
    """Visit conditional bindings too, but never merge sibling function scopes."""
    if isinstance(scope, COMPREHENSIONS):
        pending = list(comprehension_body(scope))
    elif isinstance(scope, ast.ClassDef):
        pending = list(scope.body)
    elif isinstance(scope, (ast.FunctionDef, ast.AsyncFunctionDef, ast.Lambda)):
        yield from (n for n in ast.iter_child_nodes(scope.args) if isinstance(n, ast.arg))
        pending = [scope.body] if isinstance(scope, ast.Lambda) else list(scope.body)
    else:
        pending = list(ast.iter_child_nodes(scope))
    while pending:
        node = pending.pop()
        yield node
        if isinstance(node, COMPREHENSIONS):
            pending.append(node.generators[0].iter)
            yield from _walrus_targets(node)
        elif isinstance(node, SCOPES):
            pending.extend(_header(node))
        else:
            pending.extend(ast.iter_child_nodes(node))


def shadowed(nodes: list[ast.AST]) -> set[str]:
    names = {n.arg for n in nodes if isinstance(n, ast.arg)}
    for node in nodes:
        if isinstance(node, ast.Name) and isinstance(node.ctx, ast.Store):
            names.add(node.id)
        elif isinstance(node, (ast.ClassDef, ast.FunctionDef, ast.AsyncFunctionDef,
                               ast.ExceptHandler, ast.MatchAs, ast.MatchStar)) and node.name:
            names.add(node.name)
        elif isinstance(node, ast.MatchMapping) and node.rest:
            names.add(node.rest)
    return names


@dataclass
class Module:
    path: str
    name: str
    owner: Node
    tree: ast.Module
    lines: int
    test: bool
    names: dict[str, int] = field(default_factory=dict)
    exports: set[str] = field(default_factory=set)
    imports: dict[str, Location] = field(default_factory=dict)
    stub_names: set[str] = field(default_factory=set)
    type_imports: set[ast.Import | ast.ImportFrom] = field(default_factory=set)

    @property
    def package(self) -> str:
        return self.name if self.path.endswith('/__init__.py') else self.name.rpartition('.')[0]


@dataclass
class Analysis:
    policy: PythonPolicy
    files: dict[str, Module] = field(default_factory=dict)
    modules: dict[str, Module] = field(default_factory=dict)
    findings: dict[gate.Identity, int] = field(default_factory=dict)
    edges: dict[Location, int] = field(default_factory=dict)
    used: set[Location] = field(default_factory=set)
    used_host_imports: set[Location] = field(default_factory=set)
    references: dict[ast.AST, Location] = field(default_factory=dict)
    advice: list[tuple[str, str, int, str]] = field(default_factory=list)

    def flag(self, rule: str, path: str, target: str, line: int = 1) -> None:
        self.findings.setdefault((rule, path, target), line)

    def graph_rules(self, model: SliceMap) -> None:
        owners = {p: m.owner.name for p, m in self.files.items()}
        graph = Graph(set(owners), [Edge(a, b, False) for a, b in self.edges], set())
        for rule, source, target in gate.graph_rules(model, owners, graph):
            self.flag(rule, source, target, self.edges.get((source, target), 1))


def _read(root: Path, path: str, name: str, owner: Node, test: bool) -> Module:
    try:
        with tokenize.open(root / path) as stream:
            text = stream.read()
        tree = ast.parse(text, filename=path)
        compile(tree, path, 'exec', dont_inherit=True)
    except (SyntaxError, UnicodeError, ValueError) as exc:
        raise ConfigError(f'{path}:{getattr(exc, "lineno", None) or 1} SB-00 invalid Python: {exc}') from None
    return Module(path, name, owner, tree, len(text.splitlines()), test)


def _reviews(root: Path, result: Analysis) -> None:
    for path, targets in result.policy.review.items():
        file = root / path
        if not file.is_file() or file.resolve() != file:
            result.flag('SB-09', path, 'missing or linked review instructions')
            continue
        lines = file.read_text(encoding='utf8').splitlines()
        if lines[:1] != ['---'] or '---' not in lines[1:]:
            result.flag('SB-09', path, 'missing front matter')
            continue
        headers = lines[1:lines.index('---', 1)]
        entries = [s for s in headers if s.startswith('applyTo:')]
        if len(entries) != 1:
            result.flag('SB-09', path, 'expected one applyTo')
            continue
        line = lines.index(entries[0]) + 1
        value = entries[0].split(':', 1)[1].strip().strip("'\"")
        patterns = tuple(p.strip() for p in value.split(','))
        files = {p for p, m in result.files.items() if not m.test}
        required = {p for p in files if result.files[p].owner.name in targets}
        for pattern in patterns:
            if not any(re.match(glob_regex((pattern,)), p) for p in files):
                result.flag('SB-09', path, f'stale applyTo: {pattern}', line)
        for p in sorted(required):
            if not re.match(glob_regex(patterns), p):
                result.flag('SB-09', path, f'applyTo misses {p}', line)


def _module_name(path: str) -> str:
    parts = path.removesuffix('.py').split('/')
    if parts[-1] == '__init__':
        parts.pop()
    return '.'.join(parts) if all(part.isidentifier() for part in parts) else ''


def _register(result: Analysis, module: Module, name: str) -> None:
    other = result.modules.setdefault(name, module)
    if other is not module:
        result.flag('SB-04', module.path, f'ambiguous module: {name} also maps to {other.path}')


def _test_aliases(result: Analysis) -> None:
    for directory in result.policy.test_roots:
        prefix = directory + '/'
        found = False
        for path, module in result.files.items():
            if not path.startswith(prefix):
                continue
            if not module.test:
                result.flag('SB-04', path, 'non-test under test root')
                continue
            name = _module_name(path.removeprefix(prefix))
            if name:
                _register(result, module, name)
                found = True
        if not found:
            result.flag('SB-04', directory, 'test root has no importable tests')


def _stub_names(tree: ast.Module) -> set[str]:
    """Companion declarations only. Never promote these to runtime bindings."""
    names = set()
    for stmt in tree.body:
        if isinstance(stmt, (ast.ClassDef, ast.FunctionDef, ast.AsyncFunctionDef)):
            names.add(stmt.name)
        elif isinstance(stmt, ast.AnnAssign) and isinstance(stmt.target, ast.Name):
            names.add(stmt.target.id)
        elif isinstance(stmt, ast.Assign):
            names.update(target.id for target in stmt.targets if isinstance(target, ast.Name))
    return names


def inventory(root: Path, model: SliceMap, files: list[str]) -> Analysis:
    policy = model.python
    assert policy is not None
    result = Analysis(policy)
    vendor = {f'{VENDOR_DIR}/sbguard.py'}
    vendor.update(f'{VENDOR_DIR}/sbguard_lib/{p.name}' for p in Path(__file__).parent.glob('*.py'))
    actual = {p for p in files if p.endswith('.py')} - vendor
    declared = {p: n for n in model.nodes for p in n.paths}
    references = set(policy.reference_files)
    expected = declared.keys() | references
    for path in sorted(actual - expected):
        result.flag('SB-04', path, 'unmapped')
    for path in sorted(expected - actual):
        result.flag('SB-04', path, 'missing owned file')
    stubs = {p for p in files if p.endswith('.pyi')}
    prefix = policy.source_root + '/'
    for path in sorted(actual & expected):
        if (root / path).resolve() != root / path or not (root / path).is_file():
            result.flag('SB-04', path, 'symlink or non-file')
            continue
        if path in references:
            continue
        owner = declared[path]
        test = model.is_test(path)
        if test and (path in owner.crust or path in policy.composition_roots or path.startswith(prefix)):
            result.flag('SB-04', path, 'production classified as test')
        if not test and owner.kind != 'spine' and not path.startswith(prefix):
            result.flag('SB-04', path, 'slice outside source_root')
        name = _module_name(path.removeprefix(prefix))
        # Path-only spines are still analyzed, but cannot be import targets.
        if not name and (test or owner.kind != 'spine' or path.startswith(prefix)):
            result.flag('SB-04', path, 'invalid module path')
            continue
        module = _read(root, path, name, owner, test)
        stub = path + 'i'
        if stub in stubs:
            if (root / stub).resolve() != root / stub or not (root / stub).is_file():
                result.flag('SB-04', stub, 'linked or missing type stub')
            else:
                tree = _read(root, stub, name, owner, test).tree
                module.stub_names = _stub_names(tree)
        result.files[path] = module
        if name:
            _register(result, module, name)
    _test_aliases(result)
    _reviews(root, result)
    return result
