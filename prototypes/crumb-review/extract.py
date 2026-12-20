#!/usr/bin/env python3
"""Read two revisions of a Python repository and write the facts of one change.

The Crumb review page draws these facts. The script states only what the source shows.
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


def make_def(node: ast.AST, qual: str, kind: str) -> Def:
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
    for node in tree.body:
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            src.defs[node.name] = make_def(node, node.name, "function")
        elif isinstance(node, ast.ClassDef):
            src.defs[node.name] = make_def(node, node.name, "class")
            for child in node.body:
                if isinstance(child, (ast.FunctionDef, ast.AsyncFunctionDef)):
                    qual = f"{node.name}.{child.name}"
                    src.defs[qual] = make_def(child, qual, "method")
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


def read_diff(repo: Path, base: str, head: str, roots: list[str]) -> list[dict]:
    raw = git(repo, "diff", "-M", "-U3", "--no-color", base, head, "--", *roots).decode("utf-8", "replace")
    files: list[dict] = []
    cur: dict | None = None
    hunk: dict | None = None
    old = new = 0
    for line in raw.split("\n"):
        if line.startswith("diff --git "):
            a, b = line[len("diff --git a/") :].split(" b/", 1)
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


# ---------------------------------------------------------------- the authored review


def parse_review(text: str) -> tuple[dict, list[str]]:
    """Parse the part of the model that a person writes. Return the model and the errors."""
    review: dict = {"purposes": {}, "terms": [], "threads": [], "cases": [], "title": ""}
    errors: list[str] = []
    cur: dict | None = None
    for number, raw in enumerate(text.split("\n"), 1):
        line = "" if raw.lstrip().startswith("#") else raw.strip()
        if not line:
            continue
        words = re.findall(r'"[^"]*"|\S+', line)
        key, args = words[0], [w.strip('"') for w in words[1:]]

        def need(count: int) -> bool:
            if len(args) < count:
                errors.append(f"Line {number}: `{key}` needs {count} values.")
                return False
            return True

        if key == "title" and need(1):
            review["title"] = args[0]
        elif key == "purpose" and need(2):
            review["purposes"][args[0]] = args[1]
        elif key == "term" and need(3):
            review["terms"].append({"name": args[0], "owner": args[1], "says": args[2], "ref": args[4] if len(args) > 4 and args[3] == "at" else None, "line": number})
        elif key == "thread" and need(2):
            cur = {"id": args[0], "name": args[1], "steps": [], "line": number}
            review["threads"].append(cur)
        elif key == "case" and need(3):
            cur = {"id": args[0], "thread": args[1], "name": args[2], "given": "", "before": None, "after": None, "marks": [], "tests": [], "risk": "", "line": number}
            review["cases"].append(cur)
        elif cur is None:
            errors.append(f"Line {number}: `{key}` must follow a thread or a case.")
        elif key == "step" and "steps" in cur and need(3):
            cur["steps"].append({"id": args[0], "ref": args[1], "says": args[2], "line": number})
        elif key == "given" and "marks" in cur and need(1):
            cur["given"] = args[0]
        elif key in ("before", "after") and "marks" in cur and need(1):
            cur[key] = {"end": args[0], "says": args[1] if len(args) > 1 else ""}
        elif key == "at" and "marks" in cur and need(3):
            cur["marks"].append({"kind": "at", "step": args[0], "at": int(args[1]), "says": args[2], "line": number})
        elif key == "set" and "marks" in cur and need(5) and args[3] == "->":
            cur["marks"].append({"kind": "set", "step": args[0], "term": args[1], "from": args[2], "to": args[4], "line": number})
        elif key == "keep" and "marks" in cur and need(3):
            cur["marks"].append({"kind": "keep", "step": args[0], "term": args[1], "from": args[2], "line": number})
        elif key == "skip" and "marks" in cur and need(1):
            cur["marks"].append({"kind": "skip", "step": args[0], "says": args[1] if len(args) > 1 else "", "line": number})
        elif key == "test" and "marks" in cur and need(1):
            cur["tests"].append({"ref": args[0], "line": number})
        elif key == "risk" and "marks" in cur and need(1):
            cur["risk"] = args[0]
        else:
            errors.append(f"Line {number}: `{key}` is not valid here.")
    return review, errors


# ---------------------------------------------------------------- compare and write


def build(args: argparse.Namespace) -> tuple[dict, list[str]]:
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
            "hunks": f["hunks"],
        }
        if (a and a.error) or (b and b.error):
            notes.append(f"{path} could not be parsed: {(a and a.error) or (b and b.error)}")
        files.append(entry)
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

    # The part that a person wrote, checked against the facts.
    review, problems = ({"purposes": {}, "terms": [], "threads": [], "cases": [], "title": ""}, [])
    if args.review:
        review, problems = parse_review(Path(args.review).read_text())
    errors += problems

    def find(ref: str, tree: Tree, root: str) -> tuple[Source, Def] | None:
        path, _, qual = ref.partition("::")
        src = tree.files.get(root + path)
        d = src.defs.get(qual) if src else None
        return (src, d) if src and d else None

    on_thread: dict[str, list[str]] = defaultdict(list)
    for thread in review["threads"]:
        for step in thread["steps"]:
            hit = find(step["ref"], after, args.strip or "")
            if hit is None:
                errors.append(f"Line {step['line']}: {step['ref']} is not in the source after the change.")
                continue
            src, d = hit
            step["def"] = step["ref"] if step["ref"] in by_id else None
            step["node"] = node_of(nodes, src.path)
            step["at"] = [d.start, d.end]
            step["sig"] = d.sig
            step["path"], step["qual"] = step["ref"].split("::")
            on_thread[step["ref"]].append(thread["id"])
    threads = {t["id"]: t for t in review["threads"]}
    for case in review["cases"]:
        thread = threads.get(case["thread"])
        if thread is None:
            errors.append(f"Line {case['line']}: thread {case['thread']} is not declared.")
            continue
        steps = {s["id"]: s for s in thread["steps"]}
        for mark in case["marks"]:
            step = steps.get(mark["step"])
            if step is None:
                errors.append(f"Line {mark['line']}: step {mark['step']} is not in thread {thread['id']}.")
            elif mark["kind"] == "at" and "at" in step:
                lo, hi = step["at"]
                if not lo <= mark["at"] <= hi:
                    errors.append(f"Line {mark['line']}: line {mark['at']} is outside {step['ref']} ({lo}-{hi}).")
                else:
                    text = after.text[(args.strip or "") + step["path"]].split("\n")
                    mark["text"] = text[mark["at"] - 1].strip()
        for test in case["tests"]:
            hit = find(test["ref"], after, "")
            if hit is None:
                errors.append(f"Line {test['line']}: {test['ref']} is not a test after the change.")
            else:
                test["at"] = hit[1].start
                test["changed"] = test["ref"] in by_id
                test["new"] = by_id.get(test["ref"], {}).get("change") == "added"
    for term in review["terms"]:
        if term["ref"]:
            hit = find(term["ref"], after, args.strip or "")
            if hit is None:
                errors.append(f"Line {term['line']}: {term['ref']} is not in the source after the change.")
            else:
                term["def"] = term["ref"] if term["ref"] in by_id else None
                term["at"] = hit[1].start
                term["fields"] = hit[1].fields
                term["model"] = hit[1].model
    for d in defs:
        d["threads"] = on_thread.get(d["id"], [])

    node_out = []
    for node in nodes:
        mine = [f for f in files if f["node"] == node.name]
        count = lambda tree: sum(1 for p in tree.files if node_of(nodes, p) == node.name)  # noqa: E731
        node_out.append({
            "name": node.name,
            "kind": node.kind,
            "path": short(node.paths[0]),
            "may": node.may,
            "purpose": review["purposes"].get(node.name) or node.purpose,
            "files": [count(before), count(after)],
            "public": getattr(node, "public", None),
            "changed": len(mine),
            "added": sum(f["added"] for f in mine),
            "removed": sum(f["removed"] for f in mine),
        })

    other = numstat(repo, base, head, ["."])
    rest = [[p, a, r] for p, (a, r) in sorted(other.items()) if not p.startswith((src_root + "/", tests_root + "/"))]
    src_files = [f for f in files if not f["test"]]
    data = {
        "meta": {
            "repo": args.name,
            "url": args.url,
            "number": args.number,
            "title": review["title"],
            "base": base,
            "head": head,
            "strip": args.strip or "",
            "sliceMap": slice_source,
            "totals": {
                "files": len(other),
                "added": sum(a for a, _ in other.values()),
                "removed": sum(r for _, r in other.values()),
                "src": [len(src_files), sum(f["added"] for f in src_files), sum(f["removed"] for f in src_files)],
                "tests": [len(files) - len(src_files), sum(f["added"] for f in files if f["test"]), sum(f["removed"] for f in files if f["test"])],
            },
        },
        "nodes": node_out,
        "links": links,
        "files": files,
        "defs": defs,
        "surface": surfaces,
        "terms": review["terms"],
        "threads": review["threads"],
        "cases": review["cases"],
        "rest": rest,
        "notes": notes,
    }
    return data, errors


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--repo", required=True, help="path of a local clone")
    parser.add_argument("--base", required=True)
    parser.add_argument("--head", required=True)
    parser.add_argument("--src", default="src", help="folder that holds the package")
    parser.add_argument("--tests", default="tests")
    parser.add_argument("--strip", default="", help="path prefix to leave out of each source path")
    parser.add_argument("--review", help="the review file that a person wrote")
    parser.add_argument("--name", default="")
    parser.add_argument("--url", default="")
    parser.add_argument("--number", type=int, default=0)
    parser.add_argument("--out", required=True)
    args = parser.parse_args()
    data, errors = build(args)
    for error in errors:
        print("error:", error, file=sys.stderr)
    if errors:
        return 1
    body = ",\n".join(f"{json.dumps(k)}:{json.dumps(v, separators=(',', ':'))}" for k, v in data.items())
    Path(args.out).write_text("window.CRUMB_REVIEW = {\n" + body + "\n};\n")
    totals = data["meta"]["totals"]
    print(f"{totals['src'][0]} source files +{totals['src'][1]} -{totals['src'][2]}, {totals['tests'][0]} test files, {len(data['defs'])} changed definitions, {len(data['surface'])} public names touched, {len(data['notes'])} notes")
    return 0


if __name__ == "__main__":
    sys.exit(main())
