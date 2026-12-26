"""Python module bindings, public seams and import edges. Never execute a module."""

from __future__ import annotations

import ast
import sys
import tokenize
from importlib.util import resolve_name
from pathlib import Path

from .gate import SUPPRESSION_MARKER
from .model import SliceMap
from .pyproject import SCOPES, Analysis, Module, inventory, scope_nodes, shadowed

_DYNAMIC = {'__import__', 'exec', 'eval', 'importlib.import_module'}
_REFLECTION = {'getattr', 'vars'}


def _type_imports(module: Module) -> set[ast.Import | ast.ImportFrom]:
    """Recognize direct positive guards, never an else branch or a rebound flag."""
    nodes = list(scope_nodes(module.tree))
    blocked = shadowed(nodes)
    seen = set()
    for node in nodes:
        if isinstance(node, ast.alias):
            local = node.asname or node.name.split('.')[0]
            if local in seen:
                blocked.add(local)
            seen.add(local)
    guards = set()
    imports = set()
    for stmt in module.tree.body:
        if isinstance(stmt, ast.ImportFrom) and not stmt.level and stmt.module == 'typing':
            guards.update(a.asname or a.name for a in stmt.names if a.name == 'TYPE_CHECKING')
        elif isinstance(stmt, ast.Import):
            guards.update((a.asname or a.name) + '.TYPE_CHECKING' for a in stmt.names if a.name == 'typing')
        elif isinstance(stmt, ast.If):
            test = _dotted(stmt.test, {})
            if test in guards and test.split('.')[0] not in blocked:
                imports.update(n for n in stmt.body if isinstance(n, (ast.Import, ast.ImportFrom)))
    return imports


def _bindings(module: Module) -> set[str]:
    required = set()
    nodes = list(scope_nodes(module.tree))
    unbound = {node.target for node in nodes if isinstance(node, ast.AnnAssign) and node.value is None}
    for stmt in nodes:
        if isinstance(stmt, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
            module.names[stmt.name] = stmt.lineno
            required.add(stmt.name)
        elif isinstance(stmt, (ast.ImportFrom, ast.Import)):
            if stmt in module.type_imports or isinstance(stmt, ast.ImportFrom) and stmt.module == '__future__':
                continue
            for alias in stmt.names:
                name = alias.asname or alias.name.split('.')[0]
                module.names[name] = alias.lineno
                if module.path.endswith('/__init__.py') or alias.asname == alias.name:
                    required.add(name)
        elif isinstance(stmt, ast.Name) and isinstance(stmt.ctx, ast.Store) and stmt not in unbound:
            module.names[stmt.id] = stmt.lineno
            required.add(stmt.id)
    return required


def _surface(result: Analysis, module: Module) -> None:
    required = _bindings(module)
    if module.path not in module.owner.crust:
        return
    declarations = [s for s in module.tree.body if isinstance(s, (ast.Assign, ast.AnnAssign))
                    and any(isinstance(t, ast.Name) and t.id == '__all__'
                            for t in (s.targets if isinstance(s, ast.Assign) else [s.target]))]
    line = module.names.get('__all__', 1)
    value = declarations[0].value if len(declarations) == 1 else None
    uses = [n for n in ast.walk(module.tree) if isinstance(n, ast.Name) and n.id == '__all__']
    if len(uses) != 1 or not isinstance(value, (ast.Tuple, ast.List)) or not all(
        isinstance(e, ast.Constant) and isinstance(e.value, str) for e in value.elts
    ):
        result.flag('SB-08', module.path, 'expected one static __all__ list or tuple', line)
        return
    names = [e.value for e in value.elts]
    if names != sorted(set(names)):
        result.flag('SB-08', module.path, '__all__ must be unique and sorted', line)
    public = {name for name in required.union(names) if not name.startswith('_') and name in module.names}
    for name in sorted(public ^ set(names)):
        reason = 'missing from __all__' if name in public else 'private or undefined export'
        result.flag('SB-08', module.path, f'{reason}: {name}', module.names.get(name, line))
    module.exports = public & set(names)
    for node in scope_nodes(module.tree):
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)) and node.name == '__getattr__':
            result.flag('SB-08', module.path, 'dynamic module exports', node.lineno)


def _forbidden(result: Analysis, src: Module, dst: Module) -> bool:
    if dst.owner.role == 'entrypoint':
        return True
    if src.owner == dst.owner:
        return False
    if dst.owner.name not in src.owner.may_depend_on:
        return True
    if dst.owner.role == 'adapter' and src.path not in result.policy.composition_roots:
        return True
    if src.owner.role == 'domain' and dst.owner.role != 'domain':
        return True
    return src.owner.role == 'adapter' and dst.owner.role in ('service', 'composition')


def _edge(result: Analysis, src: Module, dst: Module, member: str, line: int) -> None:
    result.edges.setdefault((src.path, dst.path), line)
    if _forbidden(result, src, dst):
        result.flag('SB-02', src.path, dst.path, line)
    if not src.test and dst.test:
        result.flag('SB-05', src.path, dst.path, line)
    if src.owner == dst.owner:
        return
    if dst.path not in dst.owner.crust or (member and member not in dst.exports):
        result.flag('SB-05' if src.test else 'SB-01', src.path,
                    dst.path + (':' + member if member else ''), line)


def _from(src: Module, stmt: ast.ImportFrom) -> str:
    name = '.' * stmt.level + (stmt.module or '')
    try:
        return resolve_name(name, src.package)
    except ImportError:
        return ''


def _host_import(result: Analysis, src: Module, stmt: ast.ImportFrom, alias: ast.alias, base: str) -> bool:
    if stmt.level != 1 or not stmt.module:
        return False
    host = (src.path, f'.{stmt.module}:{alias.name}')
    if host not in result.policy.host_imports:
        return False
    result.used_host_imports.add(host)
    if any(m == base or m.startswith(base + '.') for m in result.modules):
        result.flag('SB-00', src.path, f'host import shadows local module: {base}', alias.lineno)
        return False  # Still check the local edge.
    return True


def _imports(result: Analysis, src: Module, nodes: list[ast.AST], top: bool) -> dict[str, str]:
    aliases = {}
    for stmt in reversed(nodes):
        if not isinstance(stmt, (ast.Import, ast.ImportFrom)):
            continue
        base = _from(src, stmt) if isinstance(stmt, ast.ImportFrom) else None
        for alias in stmt.names:
            line = alias.lineno
            if alias.name == '*':
                result.flag('SB-00', src.path, f'star import: {base}', line)
                continue
            if base and isinstance(stmt, ast.ImportFrom) and _host_import(result, src, stmt, alias, base):
                continue
            path = alias.name if base is None else f'{base}.{alias.name}'
            if stmt in src.type_imports and path not in result.modules and base in result.modules:
                dst = result.modules[base]
                if alias.name not in dst.names and alias.name in dst.stub_names:
                    _edge(result, src, dst, alias.name, line)
                    continue
            local = alias.asname or alias.name.split('.')[0]
            binding = path if base is not None or alias.asname else local
            if local in aliases and aliases[local] != binding and (binding in result.modules or aliases[local] in result.modules):
                result.flag('SB-00', src.path, f'ambiguous module alias: {local}', line)
            aliases[local] = binding
            exported = top and local in src.exports
            if exported and (base is None or path in result.modules or alias.name.startswith('_')):
                result.flag('SB-08', src.path, f'module or private re-export: {local}', line)
            if path in result.modules:
                dst, member = result.modules[path], ''
            elif base in result.modules:
                dst, member = result.modules[base], alias.name
                if member not in dst.names:
                    result.flag('SB-00', src.path, f'unresolved: {path}', line)
            else:
                package = path.split('.')[0]
                if (isinstance(stmt, ast.ImportFrom) and stmt.level or
                        package not in sys.stdlib_module_names and package not in result.policy.external or
                        any(m.split('.')[0] == package for m in result.modules)):
                    result.flag('SB-00', src.path, f'unresolved: {path}', line)
                continue
            _edge(result, src, dst, member, line)
            if stmt not in src.type_imports:
                # The import initializes the module when its enclosing unit runs.
                result.references[alias] = (dst.path, '')
            if top and binding == path:
                src.imports[local] = (dst.path, member)
            if exported and not src.test and src.owner != dst.owner:
                result.used.add((dst.path, member))
    return aliases


def _dotted(node: ast.AST, aliases: dict[str, str]) -> str:
    if isinstance(node, ast.Name):
        return aliases.get(node.id, node.id)
    if isinstance(node, ast.Attribute):
        return f'{_dotted(node.value, aliases)}.{node.attr}'
    return ''


def _access(result: Analysis, src: Module, node: ast.expr, aliases: dict[str, str]) -> None:
    first = node
    while isinstance(first, ast.Attribute):
        first = first.value
    if not isinstance(first, ast.Name) or first.id not in aliases:
        return
    parts = _dotted(node, aliases).split('.')
    for end in range(len(parts), 0, -1):
        dst = result.modules.get('.'.join(parts[:end]))
        if dst is None:
            continue
        member = parts[end] if end < len(parts) else ''
        if dst != src:
            _edge(result, src, dst, member, node.lineno)
        if member:
            if member not in dst.names:
                result.flag('SB-00', src.path, f'unresolved: {dst.name}.{member}', node.lineno)
            result.references[node] = (dst.path, member)
            if not src.test and dst.owner != src.owner:
                result.used.add((dst.path, member))
        return


def _literal_external(result: Analysis, call: ast.Call) -> bool:
    if len(call.args) != 1 or call.keywords or not isinstance(call.args[0], ast.Constant):
        return False
    name = call.args[0].value
    return name in result.policy.external and not any(m.split('.')[0] == name for m in result.modules)


def _inspect(result: Analysis, src: Module, scope: ast.AST, inherited: dict[str, str]) -> None:
    nodes = list(scope_nodes(scope))
    hidden = shadowed(nodes)
    aliases = {k: v for k, v in inherited.items() if k not in hidden}
    top = scope is src.tree
    aliases.update(_imports(result, src, nodes, top))
    for stmt in sorted((n for n in nodes if isinstance(n, (ast.Assign, ast.AnnAssign))), key=lambda n: n.lineno):
        source = _dotted(stmt.value, aliases).removeprefix('builtins.')
        if source in result.modules or source in _DYNAMIC or source in _REFLECTION or source == 'typing.Protocol':
            for target in stmt.targets if isinstance(stmt, ast.Assign) else [stmt.target]:
                if isinstance(target, ast.Name):
                    aliases[target.id] = source
    prefixes = {n.value for n in nodes if isinstance(n, ast.Attribute)}
    for node in nodes:
        if isinstance(node, SCOPES):
            # Class namespaces do not enclose method bodies or nested classes.
            _inspect(result, src, node, inherited if isinstance(scope, ast.ClassDef) else aliases)
        if top and isinstance(node, (ast.Assign, ast.AnnAssign)):
            targets = node.targets if isinstance(node, ast.Assign) else [node.target]
            source = _dotted(node.value, aliases)
            if (source in result.modules or source.split('.')[-1].startswith('_')) and any(
                isinstance(t, ast.Name) and t.id in src.exports for t in targets
            ):
                result.flag('SB-08', src.path, f'module or private re-export: {source}', node.lineno)
        if isinstance(node, ast.Call):
            fn = _dotted(node.func, aliases).removeprefix('builtins.')
            if fn == 'importlib.import_module' and _literal_external(result, node):
                continue
            if fn in _DYNAMIC:
                result.flag('SB-00', src.path, f'dynamic: {fn}', node.lineno)
            if fn in _REFLECTION and node.args and _dotted(node.args[0], aliases) in result.modules:
                result.flag('SB-00', src.path, f'reflection: {fn}', node.lineno)
        if isinstance(node, ast.ClassDef) and src.owner.role == 'adapter':
            for base in node.bases:
                base = base.value if isinstance(base, ast.Subscript) else base
                if _dotted(base, aliases) in ('typing.Protocol', 'typing_extensions.Protocol'):
                    result.flag('SB-11', src.path, f'adapter owns Protocol: {node.name}', node.lineno)
        if isinstance(node, (ast.Name, ast.Attribute)) and isinstance(node.ctx, ast.Load) and node not in prefixes:
            _access(result, src, node, aliases)


def analyze(root: Path, model: SliceMap, files: list[str]) -> Analysis:
    result = inventory(root, model, files)
    local_typing = any(m.split('.')[0] == 'typing' for m in result.modules)
    for module in result.files.values():
        if not local_typing:
            module.type_imports = _type_imports(module)
        _surface(result, module)
    for module in result.files.values():
        _inspect(result, module, module.tree, {})
        with tokenize.open(root / module.path) as stream:
            for token in tokenize.generate_tokens(stream.readline):
                if token.type == tokenize.COMMENT and SUPPRESSION_MARKER.search(token.string):
                    result.flag('SB-07', module.path, f'inline: {token.string}', token.start[0])
    for path, binding in result.policy.host_imports - result.used_host_imports:
        result.flag('SB-00', path, f'stale host import: {binding}')
    result.graph_rules(model)
    return result
