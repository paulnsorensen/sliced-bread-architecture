#!/usr/bin/env python3
"""Read two revisions of a Python repository and write the facts of one change.

The output is a Crumb graph document, and the diff lines as evidence beside it.
The script states only what the source shows. It reads no file that a person wrote about the code.
A reference is a name in the source. It is not a recorded call.
"""

from __future__ import annotations

import argparse
import ast
import hashlib
import io
import json
import re
import subprocess
import sys
import tarfile
import tomllib
from collections import defaultdict
from dataclasses import dataclass, field
from pathlib import Path, PurePosixPath

MODEL_MARKS = {
    "dataclass": "dataclass",
    "Enum": "enum",
    "StrEnum": "enum",
    "IntEnum": "enum",
    "NamedTuple": "record",
    "TypedDict": "record",
    "Protocol": "port",
    "BaseModel": "record",
}
ENTRY_DECORATOR = re.compile(r"\.(command|tool|get|post|put|delete|route|callback)\b")
HUNK = re.compile(r"^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@ ?(.*)$")
# Git writes a path in C quotes when it has a byte above 127, a quote, a backslash or a control character.
QUOTED = r'"(?:[^"\\]|\\.)*"'
DIFF = re.compile(rf"^diff --git ({QUOTED}|a/.*?) ({QUOTED}|b/.*)$")
FORMAT = "crumb-graph/1"
VERSION = "0.3"
SCOPES = (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef, ast.Lambda)
EXITS: dict[type, str] = {ast.Return: "return", ast.Raise: "raise", ast.Continue: "continue", ast.Break: "break"}
# Why the conditions of a line can be incomplete. The order is the order of the language.
UNREAD = ("loop", "handler", "match", "nested", "operand", "part", "exit")
LINE_END = re.compile(r"\r\n|\r|\n")
# What a line can hold before and after one branch of a conditional expression and still hold only the branch.
BEFORE_BRANCH = re.compile(r"(?:[\s(\[{]|\belse\b)*")
AFTER_BRANCH = re.compile(r"[\s)\]},]*(?:#.*)?")


def git(repo: Path, *args: str) -> bytes:
    return subprocess.run(
        ["git", "-C", str(repo), *args], check=True, capture_output=True
    ).stdout


def digest(text: str) -> str:
    return hashlib.sha1(text.encode()).hexdigest()[:12]


# ---------------------------------------------------------------- one source file


@dataclass
class Def:
    qual: str
    kind: str  # function | class | method
    start: int  # first line, decorators included
    line: int
    end: int
    sig: str
    doc: str
    shape: str  # digest without the docstring
    full: str  # digest with the docstring
    decorators: list[str]
    model: str | None = None
    fields: dict[str, str] = field(default_factory=dict)
    names: list[tuple[str, int, bool]] = field(default_factory=list)
    flow: dict | None = None


@dataclass
class Imp:
    local: str
    module: str
    name: str | None
    line: int
    typing: bool


@dataclass
class Source:
    path: str
    module: str
    is_pkg: bool
    doc: str = ""
    defs: dict[str, Def] = field(default_factory=dict)
    imports: dict[str, Imp] = field(default_factory=dict)
    sites: list[Imp] = field(default_factory=list)
    exports: list[str] | None = None
    error: str | None = None

    def at(self, line: int) -> str | None:
        """Return the innermost definition that holds a line."""
        best: Def | None = None
        for d in self.defs.values():
            if d.start <= line <= d.end and (best is None or d.start >= best.start):
                best = d
        return best.qual if best else None


def dotted(node: ast.AST) -> str | None:
    parts: list[str] = []
    while isinstance(node, ast.Attribute):
        parts.append(node.attr)
        node = node.value
    if isinstance(node, ast.Name):
        parts.append(node.id)
        return ".".join(reversed(parts))
    return None


class Names(ast.NodeVisitor):
    """Collect each name chain that a definition reads, with its line."""

    def __init__(self) -> None:
        self.out: list[tuple[str, int, bool]] = []

    def visit_Call(self, node: ast.Call) -> None:
        self._chain(node.func, True)
        for arg in node.args:
            self.visit(arg)
        for kw in node.keywords:
            self.visit(kw.value)

    def visit_Attribute(self, node: ast.Attribute) -> None:
        self._chain(node, False)

    def visit_Name(self, node: ast.Name) -> None:
        if isinstance(node.ctx, ast.Load):
            self.out.append((node.id, node.lineno, False))

    def _chain(self, node: ast.AST, call: bool) -> None:
        chain = dotted(node)
        if chain:
            self.out.append((chain, node.lineno, call))
        elif isinstance(node, ast.Attribute):
            self.out.append(("?." + node.attr, node.lineno, call))
            self.visit(node.value)
        else:
            self.visit(node)


def strip_doc(body: list[ast.stmt]) -> list[ast.stmt]:
    first = body[0] if body else None
    if (
        isinstance(first, ast.Expr)
        and isinstance(first.value, ast.Constant)
        and isinstance(first.value.value, str)
    ):
        return body[1:]
    return body


def signature(node: ast.AST) -> str:
    if isinstance(node, ast.ClassDef):
        bases = [ast.unparse(b) for b in node.bases]
        bases += [f"{k.arg}={ast.unparse(k.value)}" for k in node.keywords]
        return f"class {node.name}" + (f"({', '.join(bases)})" if bases else "")
    assert isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef))
    prefix = "async def" if isinstance(node, ast.AsyncFunctionDef) else "def"
    returns = f" -> {ast.unparse(node.returns)}" if node.returns else ""
    return f"{prefix} {node.name}({ast.unparse(node.args)}){returns}"


def model_kind(node: ast.ClassDef) -> str | None:
    marks = [ast.unparse(d) for d in node.decorator_list] + [ast.unparse(b) for b in node.bases]
    for mark in marks:
        for key, kind in MODEL_MARKS.items():
            if re.search(rf"\b{key}\b", mark):
                return kind
    return None


def first_line(node: ast.stmt) -> int:
    decorators = getattr(node, "decorator_list", [])
    return min([node.lineno, *(d.lineno for d in decorators)])


def lines_of(stmts: list[ast.stmt]) -> list[int] | None:
    if not stmts:
        return None
    return [first_line(stmts[0]), stmts[-1].end_lineno or stmts[-1].lineno]


def branch_lines(branch: ast.expr, rows: list[str]) -> tuple[list[int] | None, list[int]]:
    """The lines on which one branch of a conditional expression is the only code, and the lines that also hold other code."""
    first, last = branch.lineno, branch.end_lineno or branch.lineno
    shared: list[int] = []
    # The column offsets count UTF-8 bytes, so the cut is made in the encoded line.
    before = rows[first - 1].encode()[: branch.col_offset].decode(errors="replace")
    after = rows[last - 1].encode()[branch.end_col_offset :].decode(errors="replace")
    if not BEFORE_BRANCH.fullmatch(before):
        shared.append(first)
        first += 1
    if not AFTER_BRANCH.fullmatch(after):
        shared.append(last)
        last -= 1
    return ([first, last] if first <= last else None), shared


def leaves_loop(body: list[ast.stmt]) -> bool:
    """True when the body of a loop holds a `return`, a `raise`, or a `break` that belongs to this loop."""
    todo: list[tuple[ast.AST, bool]] = [(stmt, True) for stmt in body]
    while todo:
        node, own = todo.pop()
        if isinstance(node, (ast.Return, ast.Raise)) or (own and isinstance(node, ast.Break)):
            return True
        if isinstance(node, (ast.For, ast.AsyncFor, ast.While)):
            # A `break` in the body of a nested loop ends that loop. A `break` in its `else` part ends this loop.
            todo += [(stmt, False) for stmt in node.body] + [(stmt, own) for stmt in node.orelse]
        elif not isinstance(node, SCOPES):
            todo += [(child, own) for child in ast.iter_child_nodes(node)]
    return False


def merge_marks(marks: list[tuple[str, int, int]]) -> list[dict]:
    """Join the ranges that have the same word and touch or overlap. Sort them by first line."""
    out: list[dict] = []
    for why in UNREAD:
        open_range: dict | None = None
        for first, last in sorted((a, b) for word, a, b in marks if word == why):
            if open_range is not None and first <= open_range["at"][1] + 1:
                open_range["at"][1] = max(open_range["at"][1], last)
            else:
                open_range = {"at": [first, last], "why": why}
                out.append(open_range)
    return sorted(out, key=lambda item: (item["at"][0], UNREAD.index(item["why"])))


def read_flow(func: ast.FunctionDef | ast.AsyncFunctionDef, rows: list[str]) -> dict:
    """The conditions inside one function, and the names and lines that a reader needs to follow them."""
    decisions: list[dict] = []
    assigns: list[dict] = []
    spans: list[list[int]] = []
    rebinds: set[str] = set()
    marks: list[tuple[str, int, int]] = []
    params = func.args
    for arg in [*params.posonlyargs, *params.args, *params.kwonlyargs, params.vararg, params.kwarg]:
        if arg is not None:
            rebinds.add(arg.arg)

    def mark(why: str, first: int, last: int) -> None:
        if first <= last:
            marks.append((why, first, last))

    def ends_with_exit(block: list[ast.stmt]) -> bool:
        return bool(block) and type(block[-1]) in EXITS

    def mark_unread(node: ast.AST, owner: ast.stmt | None) -> None:
        """Mark the lines that run or not for a reason that no decision states."""
        last = getattr(node, "end_lineno", None) or getattr(node, "lineno", 0)
        if isinstance(node, (ast.For, ast.AsyncFor)):
            mark("loop", first_line(node.body[0]), last)
        elif isinstance(node, (ast.Try, ast.TryStar)):
            for handler in node.handlers:
                mark("handler", handler.lineno, handler.end_lineno or handler.lineno)
            if node.orelse:
                mark("handler", first_line(node.orelse[0]), node.orelse[-1].end_lineno or last)
        elif isinstance(node, ast.Match):
            mark("match", (node.subject.end_lineno or node.lineno) + 1, last)
        elif isinstance(node, (ast.BoolOp, ast.ListComp, ast.SetComp, ast.DictComp, ast.GeneratorExp)):
            mark("operand", node.lineno + 1, last)
        elif isinstance(node, ast.While) and node.orelse and leaves_loop(node.body):
            # The `else` part runs only when the condition is false. This loop can end before that.
            mark("exit", first_line(node.orelse[0]), node.orelse[-1].end_lineno or last)
        # An exit inside the block of another statement decides the lines after that statement.
        # `rest` states only the lines of the same block.
        leaves = isinstance(node, ast.If) and (ends_with_exit(node.body) or ends_with_exit(node.orelse))
        if type(node) in EXITS:
            ends_branch = isinstance(owner, ast.If) and (
                node is owner.body[-1] or (bool(owner.orelse) and node is owner.orelse[-1])
            )
            leaves = not ends_branch
        if leaves and owner is not None:
            mark("exit", (owner.end_lineno or owner.lineno) + 1, func.end_lineno or func.lineno)

    def bind(target: ast.AST) -> None:
        for n in ast.walk(target):
            if isinstance(n, ast.Name) and isinstance(n.ctx, (ast.Store, ast.Del)):
                rebinds.add(n.id)

    def note(stmt: ast.stmt) -> None:
        place = [first_line(stmt), stmt.end_lineno or stmt.lineno]
        if isinstance(stmt, ast.Assign):
            if len(stmt.targets) == 1 and isinstance(stmt.targets[0], ast.Name):
                assigns.append({"name": stmt.targets[0].id, "at": place})
            else:
                for target in stmt.targets:
                    bind(target)
        elif isinstance(stmt, ast.AnnAssign):
            if stmt.value is not None and isinstance(stmt.target, ast.Name):
                assigns.append({"name": stmt.target.id, "at": place})
        elif isinstance(stmt, (ast.AugAssign, ast.For, ast.AsyncFor)):
            bind(stmt.target)
        elif isinstance(stmt, (ast.With, ast.AsyncWith)):
            for item in stmt.items:
                if item.optional_vars is not None:
                    bind(item.optional_vars)
        elif isinstance(stmt, ast.Delete):
            for target in stmt.targets:
                bind(target)
        elif isinstance(stmt, (ast.Global, ast.Nonlocal)):
            rebinds.update(stmt.names)
        elif isinstance(stmt, getattr(ast, "TypeAlias", ())):
            # A `type` statement binds its name. Python has it from 3.12.
            bind(stmt.name)
        elif isinstance(stmt, (ast.Import, ast.ImportFrom)):
            for alias in stmt.names:
                if alias.name != "*":
                    whole = alias.name.split(".")[0] if isinstance(stmt, ast.Import) else alias.name
                    rebinds.add(alias.asname or whole)
        if not (hasattr(stmt, "body") or isinstance(stmt, ast.Match)) and place[1] > place[0]:
            spans.append(place)

    def decide(node: ast.If | ast.While | ast.IfExp, after: list[ast.stmt]) -> None:
        test = node.test
        reads = {n.id for n in ast.walk(test) if isinstance(n, ast.Name) and isinstance(n.ctx, ast.Load)}
        decision: dict = {
            "kind": "expr" if isinstance(node, ast.IfExp) else "while" if isinstance(node, ast.While) else "if",
            "at": [test.lineno, test.end_lineno or test.lineno],
            "test": ast.unparse(test),
            "reads": sorted(reads),
        }
        if isinstance(node, ast.IfExp):
            for key, branch in (("yes", node.body), ("no", node.orelse)):
                decision[key], shared = branch_lines(branch, rows)
                for line in shared:
                    # The condition decides one part of this line, and no decision states that part.
                    # A line of the condition needs no mark. The answer for it is the condition.
                    if not decision["at"][0] <= line <= decision["at"][1]:
                        mark("part", line, line)
        else:
            decision["yes"] = lines_of(node.body)
            decision["no"] = lines_of(node.orelse)
        exit_yes = exit_no = rest = None
        if isinstance(node, ast.If):
            exit_yes = EXITS.get(type(node.body[-1]))
            exit_no = EXITS.get(type(node.orelse[-1])) if node.orelse else None
            if (exit_yes or exit_no) and after:
                rest = lines_of(after)
        decision["exit"] = exit_yes
        decision["exitNo"] = exit_no
        decision["rest"] = rest
        decisions.append(decision)

    def visit(node: ast.AST, after: list[ast.stmt], owner: ast.stmt | None) -> None:
        """Read one node. `owner` is the statement that owns the block around it, or None for the function."""
        if isinstance(node, SCOPES):
            if not isinstance(node, ast.Lambda):
                rebinds.add(node.name)
            # A nested scope can bind a name of this definition. A `nonlocal` statement inside it does that.
            # So does `:=` in a decorator, a default, a base or an annotation, because they run in this definition.
            # The reader takes each `:=` inside the nested scope. It can list a name that only the nested scope binds.
            for inner in ast.walk(node):
                if isinstance(inner, ast.Nonlocal):
                    rebinds.update(inner.names)
                elif isinstance(inner, ast.NamedExpr):
                    bind(inner.target)
            mark("nested", first_line(node), node.end_lineno or node.lineno)  # type: ignore[arg-type]
            return
        if isinstance(node, ast.stmt):
            note(node)
        elif isinstance(node, ast.NamedExpr):
            bind(node.target)
        elif isinstance(node, ast.comprehension):
            bind(node.target)
        elif isinstance(node, ast.ExceptHandler) and node.name:
            rebinds.add(node.name)
        elif isinstance(node, (ast.MatchAs, ast.MatchStar)) and node.name:
            rebinds.add(node.name)
        elif isinstance(node, ast.MatchMapping) and node.rest:
            rebinds.add(node.rest)
        mark_unread(node, owner)
        if isinstance(node, (ast.If, ast.While, ast.IfExp)):
            decide(node, after)
        inner = node if isinstance(node, ast.stmt) else owner
        for _, value in ast.iter_fields(node):
            if isinstance(value, ast.AST):
                visit(value, [], inner)
            elif isinstance(value, list):
                for i, item in enumerate(value):
                    if isinstance(item, ast.AST):
                        visit(item, value[i + 1 :] if isinstance(item, ast.stmt) else [], inner)

    for i, stmt in enumerate(func.body):
        visit(stmt, func.body[i + 1 :], None)
    return {
        "decisions": decisions,
        "assigns": assigns,
        "rebinds": sorted(rebinds),
        "spans": spans,
        "unread": merge_marks(marks),
    }


def make_def(node: ast.AST, qual: str, kind: str, rows: list[str]) -> Def:
    assert isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef))
    decorators = [ast.unparse(d) for d in node.decorator_list]
    start = min([node.lineno] + [d.lineno for d in node.decorator_list])
    own = node.body
    if isinstance(node, ast.ClassDef):
        own = [s for s in node.body if not isinstance(s, (ast.FunctionDef, ast.AsyncFunctionDef))]
    head = signature(node) + "|" + "|".join(decorators)
    shape = digest(head + "|".join(ast.dump(s) for s in strip_doc(own)))
    full = digest(head + "|".join(ast.dump(s) for s in own))
    names = Names()
    for dec in node.decorator_list:
        names.visit(dec)
    if isinstance(node, ast.ClassDef):
        for part in [*node.bases, *own]:
            names.visit(part)
    else:
        names.visit(node.args)
        if node.returns:
            names.visit(node.returns)
        for stmt in node.body:
            names.visit(stmt)
        # A bare name that the function binds is not the import of the same name.
        bound = bound_names(node)
        names.out = [item for item in names.out if item[0] not in bound]
    out = Def(
        qual=qual,
        kind=kind,
        start=start,
        line=node.lineno,
        end=node.end_lineno or node.lineno,
        sig=signature(node),
        doc=(ast.get_docstring(node) or "").strip().split("\n")[0],
        shape=shape,
        full=full,
        decorators=decorators,
        names=names.out,
    )
    if not isinstance(node, ast.ClassDef):
        out.flow = read_flow(node, rows)
    if isinstance(node, ast.ClassDef):
        out.model = model_kind(node)
        for stmt in own:
            if isinstance(stmt, ast.AnnAssign) and isinstance(stmt.target, ast.Name):
                out.fields[stmt.target.id] = ast.unparse(stmt.annotation)
            elif isinstance(stmt, ast.Assign) and out.model == "enum":
                for target in stmt.targets:
                    if isinstance(target, ast.Name):
                        out.fields[target.id] = ast.unparse(stmt.value)
    return out


def parse_source(path: str, module: str, text: str, internal: set[str]) -> Source:
    src = Source(path=path, module=module, is_pkg=path.endswith("__init__.py"))
    try:
        tree = ast.parse(text)
    except SyntaxError as exc:
        src.error = f"line {exc.lineno}: {exc.msg}"
        return src
    src.doc = (ast.get_docstring(tree) or "").strip().split("\n")[0]
    rows = LINE_END.split(text)
    for node in tree.body:
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            src.defs[node.name] = make_def(node, node.name, "function", rows)
        elif isinstance(node, ast.ClassDef):
            src.defs[node.name] = make_def(node, node.name, "class", rows)
            for child in node.body:
                if isinstance(child, (ast.FunctionDef, ast.AsyncFunctionDef)):
                    qual = f"{node.name}.{child.name}"
                    src.defs[qual] = make_def(child, qual, "method", rows)
        elif isinstance(node, ast.Assign):
            for target in node.targets:
                if isinstance(target, ast.Name) and target.id == "__all__":
                    try:
                        src.exports = [str(x) for x in ast.literal_eval(node.value)]
                    except ValueError:
                        src.exports = None
    package = module if src.is_pkg else module.rpartition(".")[0]

    def walk(nodes: list[ast.stmt], typing: bool) -> None:
        for node in nodes:
            if isinstance(node, ast.ImportFrom):
                base = node.module or ""
                if node.level:
                    up = package.split(".")
                    up = up[: len(up) - (node.level - 1)]
                    base = ".".join([*up, base] if base else up)
                if base.split(".")[0] in internal:
                    for alias in node.names:
                        imp = Imp(alias.asname or alias.name, base, alias.name, node.lineno, typing)
                        src.sites.append(imp)
                        src.imports[imp.local] = imp
            elif isinstance(node, ast.Import):
                for alias in node.names:
                    if alias.name.split(".")[0] in internal:
                        local = alias.asname or alias.name.split(".")[0]
                        target = alias.name if alias.asname else alias.name.split(".")[0]
                        imp = Imp(local, target, None, node.lineno, typing)
                        src.sites.append(Imp(local, alias.name, None, node.lineno, typing))
                        src.imports[local] = imp
            else:
                inner = typing or (
                    isinstance(node, ast.If) and "TYPE_CHECKING" in ast.unparse(node.test)
                )
                for name in ("body", "orelse", "finalbody", "handlers"):
                    child = getattr(node, name, None)
                    if isinstance(child, list):
                        stmts = [c for c in child if isinstance(c, (ast.stmt, ast.ExceptHandler))]
                        walk(stmts, inner if name == "body" else typing)  # type: ignore[arg-type]

    walk(tree.body, False)
    return src


# ---------------------------------------------------------------- one revision


class Tree:
    def __init__(self, repo: Path, rev: str, src_root: str, tests_root: str) -> None:
        self.rev = rev
        self.src_root = src_root
        self.tests_root = tests_root
        self.text: dict[str, str] = {}
        raw = git(repo, "archive", "--format=tar", rev, "--", src_root, tests_root)
        with tarfile.open(fileobj=io.BytesIO(raw)) as tar:
            for member in tar:
                if member.isfile() and member.name.endswith(".py"):
                    handle = tar.extractfile(member)
                    assert handle is not None
                    self.text[member.name] = handle.read().decode("utf-8", "replace")
        self.internal = {
            PurePosixPath(p).relative_to(src_root).parts[0].removesuffix(".py")
            for p in self.text
            if p.startswith(src_root + "/")
        }
        self.files: dict[str, Source] = {}
        self.modules: dict[str, str] = {}
        for path, text in self.text.items():
            module = self.module_of(path)
            self.files[path] = parse_source(path, module, text, self.internal)
            self.modules[module] = path
        self.unique: dict[str, tuple[str, str]] = {}
        seen: dict[str, list[tuple[str, str]]] = defaultdict(list)
        for path, src in self.files.items():
            if path.startswith(src_root + "/"):
                for d in src.defs.values():
                    if d.kind != "class":
                        seen[d.qual.rpartition(".")[2]].append((path, d.qual))
        for name, places in seen.items():
            if len(places) == 1 and len(name) >= 5 and not name.startswith("__"):
                self.unique[name] = places[0]

    def module_of(self, path: str) -> str:
        root = self.src_root if path.startswith(self.src_root + "/") else ""
        rel = PurePosixPath(path).relative_to(root) if root else PurePosixPath(path)
        parts = list(rel.with_suffix("").parts)
        if parts[-1] == "__init__":
            parts.pop()
        return ".".join(parts)

    def resolve(self, module: str, parts: list[str], depth: int = 0) -> tuple[str, str | None] | None:
        """Follow a name through re-exports to the file and definition that holds it."""
        while parts and f"{module}.{parts[0]}" in self.modules:
            module, parts = f"{module}.{parts[0]}", parts[1:]
        path = self.modules.get(module)
        if path is None:
            return None
        if not parts:
            return path, None
        src = self.files[path]
        name = parts[0]
        if name in src.defs:
            deep = f"{name}.{parts[1]}" if len(parts) > 1 else ""
            return path, deep if deep in src.defs else name
        imp = src.imports.get(name)
        if imp is not None and depth < 8:
            rest = ([imp.name] if imp.name else []) + parts[1:]
            return self.resolve(imp.module, rest, depth + 1)
        return path, None

    def refs(self, src: Source, d: Def) -> list[tuple[str, str, int, str, bool]]:
        """Return (path, qual, line, confidence, is a call) for each definition that `d` names."""
        out: dict[tuple[str, str], tuple[int, str, bool]] = {}
        owner = d.qual.rpartition(".")[0]

        def add(path: str, qual: str | None, line: int, conf: str, call: bool) -> bool:
            if qual is None or (path == src.path and qual == d.qual):
                return False
            known = out.get((path, qual))
            if known is None:
                out[(path, qual)] = (line, conf, call)
            else:
                best = "import" if "import" in (conf, known[1]) else "name"
                out[(path, qual)] = (line if call and not known[2] else known[0], best, known[2] or call)
            return True

        for chain, line, call in d.names:
            parts = chain.split(".")
            root, rest = parts[0], parts[1:]
            done = False
            if root in ("self", "cls") and owner and rest:
                done = f"{owner}.{rest[0]}" in src.defs and add(src.path, f"{owner}.{rest[0]}", line, "import", call)
            elif root in src.imports:
                imp = src.imports[root]
                hit = self.resolve(imp.module, ([imp.name] if imp.name else []) + rest)
                done = hit is not None and add(hit[0], hit[1], line, "import", call)
                if done and hit is not None and hit[1] is not None and rest:
                    done = hit[1].endswith(rest[-1]) or len(rest) == 0
            elif root in src.defs and root != "?":
                deep = f"{root}.{rest[0]}" if rest else ""
                done = add(src.path, deep if deep in src.defs else root, line, "import", call)
                if rest and deep not in src.defs:
                    done = False
            if not done and call and rest:
                hit2 = self.unique.get(rest[-1])
                if hit2 is not None:
                    add(hit2[0], hit2[1], line, "name", True)
        return [(p, q, line, conf, call) for (p, q), (line, conf, call) in sorted(out.items())]


# ---------------------------------------------------------------- slice map


@dataclass
class Node:
    name: str
    kind: str  # slice | spine | tests | other
    paths: list[str]
    crust: list[str]
    may: list[str]
    purpose: str = ""


def load_nodes(repo: Path, head: str, src_root: str, tests_root: str) -> tuple[list[Node], str]:
    source = f"slices.toml at {head[:8]}"
    try:
        raw = git(repo, "show", f"{head}:slices.toml").decode()
    except subprocess.CalledProcessError:
        disk = repo / "slices.toml"
        if not disk.exists():
            return [], "none"
        raw = disk.read_text()
        rev = git(repo, "log", "-1", "--format=%h", "--", "slices.toml").decode().strip()
        source = f"slices.toml at {rev} (later than the change)"
    data = tomllib.loads(raw)
    nodes = [
        Node(s["name"], kind, s["paths"], s.get("crust", []), s.get("may_depend_on", []))
        for kind in ("slice", "spine")
        for s in data.get(kind, [])
    ]
    nodes.append(Node("tests", "tests", [tests_root], [], []))
    return nodes, source


def node_of(nodes: list[Node], path: str) -> str:
    best, size = "unmapped", -1
    for node in nodes:
        for prefix in node.paths:
            if (path == prefix or path.startswith(prefix.rstrip("/") + "/")) and len(prefix) > size:
                best, size = node.name, len(prefix)
    return best


# ---------------------------------------------------------------- the diff


def bound_names(func: ast.FunctionDef | ast.AsyncFunctionDef) -> set[str]:
    """Give the names that a function binds: its parameters, its assignments and its nested definitions."""
    args = func.args
    out = {arg.arg for arg in [*args.posonlyargs, *args.args, *args.kwonlyargs, args.vararg, args.kwarg] if arg}
    stack: list[ast.AST] = list(func.body)
    while stack:
        item = stack.pop()
        if isinstance(item, SCOPES):
            if not isinstance(item, ast.Lambda):
                out.add(item.name)
            continue
        if isinstance(item, ast.Name) and isinstance(item.ctx, ast.Store):
            out.add(item.id)
        stack.extend(ast.iter_child_nodes(item))
    return out - {"self", "cls"}


def git_path(text: str) -> str:
    """Give the path of one side of a diff header, without the a/ or b/ in front."""
    if text.startswith('"'):
        text = ast.literal_eval(text).encode("latin-1").decode("utf-8", "replace")
    return text[2:]

def read_diff(repo: Path, base: str, head: str, roots: list[str]) -> list[dict]:
    raw = git(repo, "diff", "-M", "-U3", "--no-color", base, head, "--", *roots).decode("utf-8", "replace")
    files: list[dict] = []
    cur: dict | None = None
    hunk: dict | None = None
    old = new = 0
    for line in raw.split("\n"):
        if line.startswith("diff --git "):
            sides = DIFF.match(line)
            if sides is None:
                raise SystemExit(f"read.py: cannot read the diff header: {line}")
            a, b = git_path(sides[1]), git_path(sides[2])
            cur = {"old": a, "path": b, "status": "M", "added": 0, "removed": 0, "hunks": []}
            files.append(cur)
            hunk = None
        elif cur is None:
            continue
        elif hunk is None and line.startswith("new file"):
            cur["status"] = "A"
        elif hunk is None and line.startswith("deleted file"):
            cur["status"] = "D"
        elif hunk is None and line.startswith("rename from "):
            cur["status"] = "R"
        elif hunk is None and line.startswith("Binary files"):
            cur["binary"] = True
        elif (match := HUNK.match(line)) is not None:
            old, new = int(match[1]), int(match[3])
            hunk = {"o": old, "n": new, "at": match[5], "lines": []}
            cur["hunks"].append(hunk)
        elif hunk is not None and line[:1] in ("+", "-", " "):
            mark = line[0]
            hunk["lines"].append([mark, line[1:]])
            if mark == "+":
                cur["added"] += 1
            elif mark == "-":
                cur["removed"] += 1
    return files


def numstat(repo: Path, base: str, head: str, roots: list[str]) -> dict[str, tuple[int, int]]:
    out: dict[str, tuple[int, int]] = {}
    raw = git(repo, "diff", "-M", "--numstat", "-z", base, head, "--", *roots).decode()
    parts = raw.split("\0")
    i = 0
    while i < len(parts) and parts[i]:
        added, removed, path = parts[i].split("\t")
        if path == "":
            path = parts[i + 2]
            i += 2
        out[path] = (0 if added == "-" else int(added), 0 if removed == "-" else int(removed))
        i += 1
    return out


# ---------------------------------------------------------------- compare and write


def build(args: argparse.Namespace) -> tuple[dict, dict, list[str]]:
    repo = Path(args.repo)
    base = git(repo, "rev-parse", args.base).decode().strip()
    head = git(repo, "rev-parse", args.head).decode().strip()
    src_root, tests_root = args.src, args.tests
    before = Tree(repo, base, src_root, tests_root)
    after = Tree(repo, head, src_root, tests_root)
    nodes, slice_source = load_nodes(repo, head, src_root, tests_root)
    errors: list[str] = []
    notes: list[str] = []
    strip = len(args.strip) if args.strip else 0

    def short(path: str) -> str:
        return path[strip:] if strip and path.startswith(args.strip) else path

    diff = read_diff(repo, base, head, [src_root, tests_root])
    stat = numstat(repo, base, head, [src_root, tests_root])
    for f in diff:
        want = stat.get(f["path"])
        if want is not None and want != (f["added"], f["removed"]) and not f.get("binary"):
            errors.append(f"{f['path']}: the parsed diff has +{f['added']} -{f['removed']}, git reports +{want[0]} -{want[1]}.")
    missing = sorted(set(stat) - {f["path"] for f in diff})
    if missing:
        errors.append(f"The parsed diff has no entry for {len(missing)} files: {', '.join(missing[:5])}.")

    # Definitions of each changed file, compared by name.
    defs: list[dict] = []
    gone: dict[str, list[dict]] = defaultdict(list)
    fresh: dict[str, list[dict]] = defaultdict(list)
    files: list[dict] = []
    hunks: dict[str, list[dict]] = {}
    for f in diff:
        path, old = f["path"], f["old"]
        b = before.files.get(old) if f["status"] != "A" else None
        a = after.files.get(path) if f["status"] != "D" else None
        node = node_of(nodes, path)
        if node == "unmapped":
            notes.append(f"{path} is in no slice of the slice map.")
        crust = any(path in n.crust for n in nodes)
        counts: dict[str, list[int]] = defaultdict(lambda: [0, 0])
        for hunk in f["hunks"]:
            o, n = hunk["o"], hunk["n"]
            for mark, _ in hunk["lines"]:
                if mark == "+":
                    counts[(a.at(n) if a else None) or ""][0] += 1
                    n += 1
                elif mark == "-":
                    counts[(b.at(o) if b else None) or ""][1] += 1
                    o += 1
                else:
                    o, n = o + 1, n + 1
        entry = {
            "path": short(path),
            "full": path,
            "old": short(old) if old != path else None,
            "node": node,
            "status": f["status"],
            "added": f["added"],
            "removed": f["removed"],
            "doc": (a or b).doc if (a or b) else "",
            "crust": crust,
            "test": path.startswith(tests_root + "/"),
            "outside": counts[""],
        }
        if (a and a.error) or (b and b.error):
            notes.append(f"{path} could not be parsed: {(a and a.error) or (b and b.error)}")
        files.append(entry)
        hunks[entry["path"]] = f["hunks"]
        quals = list(dict.fromkeys([*(b.defs if b else {}), *(a.defs if a else {})]))
        for qual in quals:
            db = b.defs.get(qual) if b else None
            da = a.defs.get(qual) if a else None
            plus, minus = counts.get(qual, [0, 0])
            if db and da:
                if db.sig != da.sig or db.decorators != da.decorators:
                    change = "signature"
                elif db.shape != da.shape:
                    change = "body"
                elif db.full != da.full:
                    change = "doc"
                elif plus or minus:
                    change = "layout"
                else:
                    continue
            else:
                change = "added" if da else "removed"
            d = da or db
            assert d is not None
            record = {
                "id": f"{short(path if da else old)}::{qual}",
                "path": short(path if da else old),
                "node": node,
                "qual": qual,
                "kind": d.kind,
                "change": change,
                "added": plus,
                "removed": minus,
                "doc": d.doc,
                "model": d.model,
                "test": entry["test"],
                "b": {"path": short(old), "line": db.start, "end": db.end, "sig": db.sig} if db else None,
                "h": {"path": short(path), "line": da.start, "end": da.end, "sig": da.sig} if da else None,
            }
            if d.kind == "class" and (db or da):
                fb, fa = (db.fields if db else {}), (da.fields if da else {})
                delta = {
                    "added": [f"{k}: {v}" for k, v in fa.items() if k not in fb],
                    "removed": [f"{k}: {v}" for k, v in fb.items() if k not in fa],
                    "changed": [f"{k}: {fb[k]} -> {v}" for k, v in fa.items() if k in fb and fb[k] != v],
                }
                if any(delta.values()):
                    record["fields"] = delta
            if da and any(ENTRY_DECORATOR.search(x) for x in da.decorators):
                record["entry"] = True
            if da and da.flow is not None and not entry["test"]:
                record["flow"] = da.flow
            defs.append(record)
            if change == "removed":
                gone[qual].append(record)
            elif change == "added":
                fresh[qual].append(record)

    # A definition that left one file and arrived in another one moved.
    dropped: set[str] = set()
    for qual, olds in gone.items():
        news = fresh.get(qual, [])
        if len(olds) == 1 and len(news) == 1 and olds[0]["path"] != news[0]["path"] and not olds[0]["test"]:
            was, now = olds[0], news[0]
            db = before.files[args.strip + was["path"] if strip else was["path"]].defs[qual]
            da = after.files[args.strip + now["path"] if strip else now["path"]].defs[qual]
            now["change"] = "moved"
            now["b"] = was["b"]
            now["removed"] = was["removed"]
            now["edited"] = "signature" if db.sig != da.sig else "body" if db.shape != da.shape else None
            dropped.add(was["id"])
    defs = [d for d in defs if d["id"] not in dropped]
    by_id = {d["id"]: d for d in defs}

    def ident(tree: Tree, path: str, qual: str) -> str:
        return f"{short(path)}::{qual}"

    # Public names of each slice, before and after.
    def surface(tree: Tree, node: Node) -> dict[str, tuple[str, str | None]]:
        out: dict[str, tuple[str, str | None]] = {}
        for crust in node.crust:
            src = tree.files.get(crust)
            if src is None:
                continue
            names = src.exports if src.exports is not None else [*src.imports, *(q for q, d in src.defs.items() if "." not in q)]
            for name in names:
                if name.startswith("_"):
                    continue
                hit = tree.resolve(src.module, [name])
                if hit is not None:
                    out[name] = hit
        return out

    public: set[str] = set()
    surfaces: list[dict] = []
    for node in nodes:
        if not node.crust:
            continue
        sb, sa = surface(before, node), surface(after, node)
        for name in sorted(set(sb) | set(sa)):
            hit = sa.get(name) or sb.get(name)
            assert hit is not None
            target = ident(after, hit[0], hit[1]) if hit[1] else None
            tree = after if name in sa else before
            members = []
            if target:
                public.add(target)
                src = tree.files[hit[0]]
                if src.defs[hit[1]].kind == "class":  # type: ignore[index]
                    for qual, d in src.defs.items():
                        if qual.startswith(hit[1] + ".") and not qual.rpartition(".")[2].startswith("_"):  # type: ignore[operator]
                            public.add(ident(tree, hit[0], qual))
                            if ident(tree, hit[0], qual) in by_id:
                                members.append(ident(tree, hit[0], qual))
            state = "added" if name not in sb else "removed" if name not in sa else "same"
            if state == "same" and target in by_id:
                state = by_id[target]["change"]
            if state != "same" or members:
                surfaces.append({"node": node.name, "name": name, "state": state, "def": target if target in by_id else None, "where": short(hit[0]), "members": members})
        counts_b, counts_a = len(sb), len(sa)
        node.purpose = (after.files.get(node.crust[0]) or Source("", "", True)).doc
        setattr(node, "public", [counts_b, counts_a])
    for d in defs:
        d["public"] = d["id"] in public

    # Imports from one slice to another, before and after.
    def edges(tree: Tree) -> dict[tuple[str, str], list[dict]]:
        out: dict[tuple[str, str], list[dict]] = defaultdict(list)
        crusts = {c for n in nodes for c in n.crust}
        for path, src in tree.files.items():
            origin = node_of(nodes, path)
            if origin == "tests":
                continue
            for imp in src.sites:
                module = imp.module
                if imp.name and f"{module}.{imp.name}" in tree.modules:
                    module = f"{module}.{imp.name}"
                first = tree.modules.get(module)
                if first is None:
                    continue
                target = node_of(nodes, first)
                if target in (origin, "unmapped", "tests"):
                    continue
                owner = next((n for n in nodes if n.name == target), None)
                deep = bool(owner and owner.crust and first not in crusts)
                out[(origin, target)].append({"file": short(path), "line": imp.line, "name": imp.name or imp.module.rpartition(".")[2], "deep": deep, "typing": imp.typing})
        return out

    eb, ea = edges(before), edges(after)
    links: list[dict] = []
    for pair in sorted(set(eb) | set(ea)):
        was = {(s["file"], s["name"]) for s in eb.get(pair, [])}
        now = {(s["file"], s["name"]) for s in ea.get(pair, [])}
        owner = next((n for n in nodes if n.name == pair[0]), None)
        links.append({
            "from": pair[0],
            "to": pair[1],
            "before": len(was),
            "after": len(now),
            "allowed": bool(owner and pair[1] in owner.may),
            "deep": [sum(1 for s in eb.get(pair, []) if s["deep"]), sum(1 for s in ea.get(pair, []) if s["deep"])],
            "new": [s for s in ea.get(pair, []) if (s["file"], s["name"]) not in was],
            "gone": [s for s in eb.get(pair, []) if (s["file"], s["name"]) not in now],
        })

    # Who names each changed definition, in the source after the change.
    callers: dict[str, list[dict]] = defaultdict(list)
    uses: dict[str, list[str]] = defaultdict(list)
    tests: dict[str, list[dict]] = defaultdict(list)
    changed_tests = {d["id"] for d in defs if d["test"]}
    for path, src in after.files.items():
        is_test = path.startswith(tests_root + "/")
        for d in src.defs.values():
            me = ident(after, path, d.qual)
            for tpath, tqual, line, conf, call in after.refs(src, d):
                target = ident(after, tpath, tqual)
                if target not in by_id or by_id[target]["test"]:
                    continue
                item = {"path": short(path), "qual": d.qual, "line": line, "conf": conf, "call": call, "node": node_of(nodes, path), "def": me if me in by_id else None}
                if is_test:
                    if d.qual.rpartition(".")[2].startswith("test_"):
                        item["changed"] = me in changed_tests
                        tests[target].append(item)
                else:
                    callers[target].append(item)
                    if me in by_id and call:
                        uses[me].append(target)
    for d in defs:
        d["callers"] = callers.get(d["id"], [])
        d["uses"] = sorted(set(uses.get(d["id"], [])))
        named = tests.get(d["id"], [])
        d["tests"] = sorted(named, key=lambda t: (not t["changed"], t["path"], t["qual"]))[:40]
        d["testCount"] = [sum(1 for t in named if t["changed"]), len(named)]

    # Every definition after the change. A person can name one that the change did not touch.
    index: dict[str, dict] = {}
    for path, src in sorted(after.files.items()):
        is_test = path.startswith(tests_root + "/")
        rows: list[list] = []
        for d in src.defs.values():
            row: list = [d.qual, d.kind, d.start, d.end]
            if not is_test:
                detail: dict = {"sig": d.sig}
                if d.model:
                    detail["model"] = d.model
                    detail["fields"] = d.fields
                row.append(detail)
            rows.append(row)
        if rows:
            index[short(path)] = {"node": node_of(nodes, path), "defs": rows}

    node_out = []
    for node in nodes:
        mine = [f for f in files if f["node"] == node.name]
        count = lambda tree: sum(1 for p in tree.files if node_of(nodes, p) == node.name)  # noqa: E731
        node_out.append({
            "name": node.name,
            "kind": node.kind,
            "path": short(node.paths[0]),
            "may": node.may,
            "doc": node.purpose,
            "files": [count(before), count(after)],
            "public": getattr(node, "public", None),
            "changed": len(mine),
            "added": sum(f["added"] for f in mine),
            "removed": sum(f["removed"] for f in mine),
        })

    other = numstat(repo, base, head, ["."])
    rest = [[p, a, r] for p, (a, r) in sorted(other.items()) if not p.startswith((src_root + "/", tests_root + "/"))]
    src_files = [f for f in files if not f["test"]]
    graph = {
        "format": FORMAT,
        "reader": {"name": "crumb-reader-python", "version": VERSION},
        "source": {
            "repo": args.name,
            "base": base,
            "head": head,
            "strip": args.strip or "",
            "sliceMap": slice_source,
        },
        "totals": {
            "files": len(other),
            "added": sum(a for a, _ in other.values()),
            "removed": sum(r for _, r in other.values()),
            "src": [len(src_files), sum(f["added"] for f in src_files), sum(f["removed"] for f in src_files)],
            "tests": [len(files) - len(src_files), sum(f["added"] for f in files if f["test"]), sum(f["removed"] for f in files if f["test"])],
        },
        "nodes": node_out,
        "links": links,
        "files": files,
        "defs": defs,
        "surface": surfaces,
        "index": index,
        "rest": rest,
        "notes": notes,
    }
    bodies: dict[str, dict] = {}
    for d in defs:
        if "flow" in d:
            place = d["h"]
            text = after.text[args.strip + d["path"] if strip else d["path"]]
            rows = LINE_END.split(text)
            bodies[d["id"]] = {"line": place["line"], "text": rows[place["line"] - 1 : place["end"]]}
    evidence = {"format": "crumb-evidence/1", "base": base, "head": head, "hunks": hunks, "bodies": bodies}
    return graph, evidence, errors


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--repo", required=True, help="path of a local clone")
    parser.add_argument("--base", required=True)
    parser.add_argument("--head", required=True)
    parser.add_argument("--src", default="src", help="folder that holds the package")
    parser.add_argument("--tests", default="tests")
    parser.add_argument("--strip", default="", help="path prefix to leave out of each source path")
    parser.add_argument("--name", default="", help="name of the repository")
    parser.add_argument("--graph", required=True, help="where to write the graph document")
    parser.add_argument("--evidence", required=True, help="where to write the diff lines")
    args = parser.parse_args()
    graph, evidence, errors = build(args)
    for error in errors:
        print("error:", error, file=sys.stderr)
    if errors:
        return 1
    for path, document in ((args.graph, graph), (args.evidence, evidence)):
        Path(path).write_text(json.dumps(document, separators=(",", ":")) + "\n")
    totals = graph["totals"]
    known = sum(len(f["defs"]) for f in graph["index"].values())
    print(f"{totals['src'][0]} source files +{totals['src'][1]} -{totals['src'][2]}, {totals['tests'][0]} test files, {len(graph['defs'])} changed definitions of {known}, {len(graph['surface'])} public names touched, {len(graph['notes'])} notes")
    return 0


if __name__ == "__main__":
    sys.exit(main())
