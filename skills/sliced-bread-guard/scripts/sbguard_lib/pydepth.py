"""Python depth version 2. Count implementation, not imports or physical formatting."""

from __future__ import annotations

import ast
from collections import defaultdict
from fractions import Fraction

from .model import SliceMap
from .pyproject import (
    COMPREHENSIONS,
    Analysis,
    Location,
    Module,
    comprehension_body,
    scope_nodes,
    shadowed,
)

LOGIC = 'M08.crust_logic_statements'
COMPLEXITY = 'M10.crust_complexity'
SURFACE = 'M09.public_surface'
UNUSED = 'M12.unused_exports'
COUPLING = 'M13.dependencies'
SHARES = {'M08.share': LOGIC, 'M10.share': COMPLEXITY}
KEYS = {LOGIC, COMPLEXITY, SURFACE, UNUSED, COUPLING, *SHARES}
Value = int | dict[str, int]
Metrics = dict[str, dict[str, Value]]

_FUNCTION = (ast.FunctionDef, ast.AsyncFunctionDef)
_LOOP = (ast.For, ast.AsyncFor, ast.While)
_NEST = (*_LOOP, ast.If, ast.With, ast.AsyncWith, ast.Try, ast.TryStar, ast.Match)


def number(value: Value) -> Fraction:
    if isinstance(value, int):
        return Fraction(value)
    return Fraction(value['num'], value['den'])


def _review(result: Analysis, module: Module) -> None:
    def compare(key: str, value: int, line: int) -> None:
        limit = result.policy.limits[key]
        if value > limit:
            result.advice.append(('R.' + key, module.path, line, f'{value} > {limit}'))

    def walk(node: ast.AST, depth: int) -> None:
        if isinstance(node, _FUNCTION):
            depth = 0
            compare('function_lines', (node.end_lineno or node.lineno) - node.lineno + 1, node.lineno)
            a = node.args
            count = len(a.posonlyargs + a.args + a.kwonlyargs) + bool(a.vararg) + bool(a.kwarg)
            compare('parameters', count, node.lineno)
        if isinstance(node, _NEST):
            depth += 1
            compare('nesting', depth, node.lineno)
        for child in ast.iter_child_nodes(node):
            walk(child, depth)

    compare('file_lines', module.lines, 1)
    walk(module.tree, 0)


def _decisions(node: ast.AST) -> int:
    if isinstance(node, ast.BoolOp):
        return len(node.values) - 1
    if isinstance(node, ast.comprehension):
        return 1 + len(node.ifs)
    if isinstance(node, ast.match_case):
        capture = isinstance(node.pattern, ast.MatchAs) and node.pattern.pattern is None
        return int(not capture or node.guard is not None)
    return int(isinstance(node, (*_FUNCTION, ast.Lambda, *_LOOP, ast.If, ast.IfExp, ast.ExceptHandler)))


def _logic(node: ast.AST, scope: str) -> int:
    if isinstance(node, ast.Lambda):
        return 1
    if isinstance(node, (ast.Import, ast.ImportFrom, ast.Pass, ast.ClassDef, *_FUNCTION)):
        return 0
    if isinstance(node, ast.Expr) and isinstance(node.value, ast.Constant):
        return 0
    if not scope and isinstance(node, (ast.Assign, ast.AnnAssign)) and (
        node.value is None or isinstance(node.value, (ast.Constant, ast.Name, ast.List, ast.Tuple, ast.Dict))
    ):
        return 0
    return int(isinstance(node, ast.stmt))


class Units:
    """Traverse named definitions separately so unreferenced cycles add no denominator."""

    def __init__(self, result: Analysis):
        self.result = result
        self.counts: dict[Location, list[int]] = defaultdict(lambda: [0, 0])
        self.links: dict[Location, set[Location]] = defaultdict(set)
        self.roots: set[Location] = set()

    def add(self, module: Module) -> None:
        path = module.path
        if path in module.owner.crust or module.owner.kind == 'spine':
            self.roots.add((path, ''))
            self.roots.update((path, name) for name in module.exports)
        for alias, ref in module.imports.items():
            self.links[path, alias].add(ref)
        self._visit(module, module.tree, '', {})

    def _visit(self, module: Module, node: ast.AST, scope: str, local: dict[str, str | None]) -> None:
        path = module.path
        unit = (path, scope)
        if isinstance(node, COMPREHENSIONS):
            first = node.generators[0]
            self._visit(module, first.iter, scope, local)
            self.counts[unit][1] += _decisions(first)
            inner = local | dict.fromkeys(shadowed(list(scope_nodes(node))))
            for child in comprehension_body(node):
                self._visit(module, child, scope, inner)
            return
        if isinstance(node, (*_FUNCTION, ast.ClassDef, ast.Module, ast.Lambda)):
            local = local.copy()
            nodes = list(scope_nodes(node))
            if isinstance(node, (*_FUNCTION, ast.Lambda)):
                local.update(dict.fromkeys(shadowed(nodes)))
            for stmt in nodes:
                if isinstance(stmt, (*_FUNCTION, ast.ClassDef)):
                    name = f'{scope}.{stmt.name}' if scope else stmt.name
                    local[stmt.name] = name
                    if isinstance(node, ast.ClassDef) and stmt.name in ('__init__', '__new__', '__call__'):
                        self.links[unit].add((path, name))
        if isinstance(node, (*_FUNCTION, ast.ClassDef)) and (
            module.owner.kind == 'spine' or path in module.owner.crust
        ):
            self.roots.add(unit)
        if node in self.result.references:
            self.links[unit].add(self.result.references[node])
        elif isinstance(node, ast.Name) and isinstance(node.ctx, ast.Load):
            if target := local.get(node.id, node.id):
                self.links[unit].add((path, target))
        elif isinstance(node, ast.Attribute):
            receiver = node.value.func if isinstance(node.value, ast.Call) else node.value
            if isinstance(receiver, ast.Name):
                owner = scope.rpartition('.')[0] if receiver.id in ('self', 'cls') else local.get(receiver.id)
                if owner:
                    self.links[unit].add((path, owner + '.' + node.attr))
        self.counts[unit][0] += _logic(node, scope)
        self.counts[unit][1] += _decisions(node)
        for child in ast.iter_child_nodes(node):
            child_scope = scope
            if isinstance(child, (*_FUNCTION, ast.ClassDef)):
                child_scope = local.get(child.name) or child.name
            self._visit(module, child, child_scope, local)

    def totals(self) -> dict[str, list[int]]:
        live = set()
        pending = list(self.roots)
        while pending:
            unit = pending.pop()
            if unit not in live:
                live.add(unit)
                pending.extend(self.links.get(unit, ()))
        totals = defaultdict(lambda: [0, 0])
        for (path, name), counts in self.counts.items():
            if (path, name) in live:
                totals[path][0] += counts[0]
                totals[path][1] += counts[1]
        return totals


def measure(model: SliceMap, result: Analysis) -> tuple[Metrics, dict[str, list[str]], dict[Location, Location]]:
    edges = {}
    for a, b in sorted(result.edges):
        src, dst = result.files[a], result.files[b]
        if not src.test and not dst.test and src.owner != dst.owner:
            edges.setdefault((src.owner.name, dst.owner.name), (a, b))
    units = Units(result)
    for module in result.files.values():
        if not module.test:
            units.add(module)
            _review(result, module)
    totals = units.totals()
    metrics = {}
    unused = {}
    for node in model.slices:
        paths = [p for p in node.paths if p in result.files and not result.files[p].test]
        if not set(node.crust) <= set(paths):
            result.flag('SB-04', node.name, 'missing production crust; depth unavailable')
            continue
        slots = {(p, name) for p in node.crust for name in result.files[p].exports}
        unused[node.name] = sorted(f'{p}:{name}' for p, name in slots - result.used)
        row = {
            SURFACE: len(slots),
            UNUSED: len(unused[node.name]),
            COUPLING: sum(a == node.name for a, b in edges),
        }
        for index, (share, count) in enumerate(SHARES.items()):
            row[count] = sum(totals[p][index] for p in node.crust)
            total = sum(totals[p][index] for p in paths)
            row[share] = {'num': row[count], 'den': total or 1}
        metrics[node.name] = row
    return metrics, unused, edges
