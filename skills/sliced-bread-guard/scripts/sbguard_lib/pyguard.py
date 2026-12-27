"""Python guard commands for both working trees and staged snapshots."""

from __future__ import annotations

import hashlib
import json
from argparse import Namespace
from pathlib import Path

from . import pybaseline, pydepth, repo, wire
from .model import BASELINE_FILE, SLICES_FILE, ConfigError, SliceMap
from .pyimports import analyze
from .pyproject import Analysis

MANIFEST = 'sbguard-python.json'


def _render(root: Path, model: SliceMap) -> str:
    vendor = root / wire.VENDOR_DIR
    paths = [root / SLICES_FILE, root / wire.WORKFLOW, root / wire.HOOK,
             vendor / 'sbguard.py', vendor / 'review.md', *sorted(vendor.glob('sbguard_lib/*.py'))]
    assert model.python is not None
    paths.extend(root / path for path in model.python.reference_files)
    inputs = {p.relative_to(root).as_posix(): hashlib.sha256(p.read_bytes()).hexdigest()
              for p in paths if p.is_file() and p.resolve() == p}
    owners = {p: n.name for n in model.nodes for p in n.paths}
    data = {'version': pybaseline.VERSION, 'inputs': inputs, 'owners': owners}
    return json.dumps(data, indent=2, sort_keys=True) + '\n'


def _drift(root: Path, model: SliceMap) -> bool:
    path = root / MANIFEST
    return path.is_symlink() or not path.is_file() or path.read_text(encoding='utf8') != _render(root, model)


def _diagnostic(rule: str, path: str, line: int, message: str, level: str = 'error') -> dict:
    return {'id': rule, 'file': path, 'line': line, 'message': message, 'level': level}


def _compare(model: SliceMap, baseline: dict, metrics: pydepth.Metrics) -> list[dict]:
    rows = []
    caps = baseline['slices']
    for name in sorted(caps.keys() ^ metrics.keys()):
        reason = 'new slice without caps' if name in metrics else 'orphan or missing measurements'
        rows.append(_diagnostic('SB-07', BASELINE_FILE, 1, f'{name}: {reason}'))
    for name in sorted(caps.keys() & metrics.keys()):
        for key, value in sorted(metrics[name].items()):
            cap = caps[name][key]
            if pydepth.number(value) == pydepth.number(cap):
                continue
            worse = pydepth.number(value) > pydepth.number(cap)
            status = 'regressed' if worse else 'improved'
            if key in pydepth.SHARES and worse and value['num'] <= cap['num']:
                status += ' (denominator-shrink)'
            level = 'error' if worse and baseline['mode'] == 'block' else 'report'
            msg = f'{name} {status}: {pydepth.number(cap)} -> {pydepth.number(value)}'
            rows.append(_diagnostic(key, model.node(name).crust[0], 1, msg, level))
    return rows


def _check(root: Path, model: SliceMap, args: Namespace, result: Analysis, report: dict, edges: dict) -> None:
    rows = report['diagnostics']
    path = root / BASELINE_FILE
    if not path.is_file() or path.is_symlink():
        rows.append(_diagnostic('SB-07', BASELINE_FILE, 1, 'missing or linked baseline'))
        return
    baseline = pybaseline.read(path.read_text(encoding='utf8'))
    report['mode'] = baseline['mode']
    commit = repo.resolve(args.root.resolve(), args.base)
    old = repo.read_at(args.root.resolve(), commit, SLICES_FILE)
    if old != (root / SLICES_FILE).read_text(encoding='utf8'):
        rows.append(_diagnostic('POLICY', SLICES_FILE, 1, 'review map and exceptions against trusted base', 'review'))
    for failure in pybaseline.history(args.root.resolve(), commit, baseline, report['slices']):
        rows.append(_diagnostic('SB-07', BASELINE_FILE, 1, failure))
    rows.extend(_compare(model, baseline, report['slices']))
    approved = set(map(tuple, baseline['edges']))
    for a, b in edges.keys() - approved:
        result.flag('SB-10', a, b, result.edges[edges[a, b]])
    for a, b in approved - edges.keys():
        rows.append(_diagnostic('SB-10', BASELINE_FILE, 1, f'stale {a} -> {b}; baseline --shrink',
                                'error' if args.strict else 'report'))
    waived = set(map(tuple, baseline['violations'])) | {s.identity for s in model.suppressions}
    for rule, src, dst in waived - result.findings.keys():
        rows.append(_diagnostic(rule, BASELINE_FILE, 1, f'stale exception: {src} -> {dst}',
                                'error' if args.strict else 'report'))
    for identity, line in result.findings.items():
        rule, src, dst = identity
        file = src
        if rule == 'SB-10':
            file = edges[src, dst][0]
        elif rule == 'SB-06':
            file = SLICES_FILE
        rows.append(_diagnostic(rule, file, line, f'{src} -> {dst}', 'known' if identity in waived else 'error'))


def _output(report: dict, machine: bool) -> int:
    rows = report['diagnostics']
    rows.sort(key=lambda d: (d['file'], d['line'], d['id'], d['message']))
    failed = any(d['level'] == 'error' for d in rows)
    report['pass'] = not failed
    if machine:
        print(json.dumps(report, sort_keys=True))
    else:
        for d in rows:
            print(f"{d['id']} {d['file']}:{d['line']} {d['level']}: {d['message']}")
        for name, slots in sorted(report['unused'].items()):
            for slot in slots:
                print(f'M12.unused_exports {name}: {slot}')
        print('FAIL' if failed else 'PASS')
    return int(failed)


def run(root: Path, model: SliceMap, args: Namespace, files: list[str]) -> int:
    root = root.resolve()
    if args.command == 'generate':
        if args.check:
            drift = _drift(root, model)
            print(f'DRIFT {MANIFEST}' if drift else 'no drift')
            return int(drift)
        if (root / MANIFEST).is_symlink():
            raise ConfigError(f'{MANIFEST}: symlink')
        (root / MANIFEST).write_text(_render(root, model), encoding='utf8')
        print(f'wrote {MANIFEST}')
        return 0
    result = analyze(root, model, files)
    metrics, unused, edges = pydepth.measure(model, result)
    drift = _drift(root, model)
    if args.command == 'baseline':
        if drift:
            raise ConfigError(f'DRIFT {MANIFEST}: review inputs and run generate first')
        waived = {s.identity for s in model.suppressions}
        arrows = {pair for pair in edges if ('SB-10', *pair) not in waived}
        print(pybaseline.write(root, args.init, args.adopt_new, metrics, arrows, result.findings.keys() - waived))
        return 0
    if args.command == 'scalar':
        pybaseline.validate(metrics)
        if drift or result.findings or args.slice not in metrics or args.metric not in pydepth.KEYS:
            raise ConfigError('invalid measurement, drift or unresolved findings; run measure --json')
        value = metrics[args.slice][args.metric]
        print(value if isinstance(value, int) else float(pydepth.number(value)))
        return 0
    rows = [_diagnostic(*item, 'review') for item in result.advice]
    report = {'measurement_version': pybaseline.VERSION, 'slices': metrics, 'edges': sorted(edges),
              'diagnostics': rows, 'unused': unused}
    if drift:
        rows.append(_diagnostic('DRIFT', MANIFEST, 1, 'review inputs and regenerate'))
    if args.command == 'check':
        _check(root, model, args, result, report, edges)
    else:
        for (rule, src, dst), line in result.findings.items():
            rows.append(_diagnostic(rule, src, line, dst))
        if not args.json:
            print(json.dumps(metrics, indent=2, sort_keys=True))
    return _output(report, args.json)
