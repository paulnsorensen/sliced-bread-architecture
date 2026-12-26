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


SCOPES = (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef, ast.Lambda)


def scope_nodes(scope: ast.AST):
    """Visit conditional bindings too, but never merge sibling function scopes."""
    pending = list(ast.iter_child_nodes(scope))
    while pending:
        node = pending.pop()
        yield node
        if not isinstance(node, SCOPES):
            pending.extend(ast.iter_child_nodes(node))


def shadowed(nodes: list[ast.AST]) -> set[str]:
    names = {n.arg for n in nodes if isinstance(n, ast.arg)}
    names.update(n.id for n in nodes if isinstance(n, ast.Name) and isinstance(n.ctx, ast.Store))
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


def inventory(root: Path, model: SliceMap, files: list[str]) -> Analysis:
    policy = model.python
    assert policy is not None
    result = Analysis(policy)
    vendor = {f'{VENDOR_DIR}/sbguard.py'}
    vendor.update(f'{VENDOR_DIR}/sbguard_lib/{p.name}' for p in Path(__file__).parent.glob('*.py'))
    actual = {p for p in files if p.endswith('.py')} - vendor
    declared = {p: n for n in model.nodes for p in n.paths}
    for path in sorted(actual - declared.keys()):
        result.flag('SB-04', path, 'unmapped')
    for path in sorted(declared.keys() - actual):
        result.flag('SB-04', path, 'missing owned file')
    prefix = policy.source_root + '/'
    for path in sorted(actual & declared.keys()):
        owner = declared[path]
        test = model.is_test(path)
        if (root / path).resolve() != root / path or not (root / path).is_file():
            result.flag('SB-04', path, 'symlink or non-file')
            continue
        if test and (path in owner.crust or path in policy.composition_roots or path.startswith(prefix)):
            result.flag('SB-04', path, 'production classified as test')
        if not test and owner.kind != 'spine' and not path.startswith(prefix):
            result.flag('SB-04', path, 'slice outside source_root')
        parts = path.removeprefix(prefix).removesuffix('.py').split('/')
        if parts[-1] == '__init__':
            parts.pop()
        name = '.'.join(parts)
        if name in result.modules or not parts or not all(p.isidentifier() for p in parts):
            result.flag('SB-04', path, f'ambiguous or invalid module: {name}')
            continue
        module = _read(root, path, name, owner, test)
        result.files[path] = result.modules[name] = module
    _reviews(root, result)
    return result
