"""One reviewed Python baseline: debt identities, production arrows and depth caps."""

from __future__ import annotations

import json
from pathlib import Path

from . import gate, repo
from .model import BASELINE_FILE, SLICES_FILE, ConfigError
from .pydepth import KEYS, SHARES, Metrics, number

VERSION = 'python-2'
DEBT = {'SB-01', 'SB-02', 'SB-03', 'SB-05', 'SB-06', 'SB-11'}


def _unique(items: list) -> dict:
    data = dict(items)
    if len(data) != len(items):
        raise ConfigError(f'{BASELINE_FILE}: duplicate key')
    return data


def validate(metrics: Metrics) -> None:
    if not isinstance(metrics, dict) or not metrics:
        raise ConfigError('expected a nonempty slice catalog')
    for name, row in metrics.items():
        if not name or not isinstance(row, dict) or set(row) != KEYS:
            raise ConfigError(f'{name}: missing or unknown depth metric; expected {sorted(KEYS)}')
        for key, value in row.items():
            if key in SHARES:
                valid = (isinstance(value, dict) and set(value) == {'num', 'den'}
                         and all(type(n) is int for n in value.values())
                         and 0 <= value['num'] <= value['den'] and value['den'] > 0)
            else:
                valid = type(value) is int and value >= 0
            if not valid:
                raise ConfigError(f'{name}: invalid {key}')


def read(text: str) -> dict:
    try:
        data = json.loads(text, object_pairs_hook=_unique)
        if not isinstance(data, dict) or set(data) != {
            'version', 'measurement_version', 'mode', 'violations', 'slices', 'edges'
        }:
            raise ValueError
        if (type(data['version']) is not int or data['version'] != 1
                or data['measurement_version'] != VERSION or data['mode'] not in ('report', 'block')):
            raise ValueError
        if any(i[0] not in DEBT for i in gate.load_baseline(text, BASELINE_FILE)):
            raise ValueError
        if not isinstance(data['edges'], list) or any(
            not isinstance(pair, list) or len(pair) != 2 or not all(isinstance(n, str) and n for n in pair)
            for pair in data['edges']
        ):
            raise ValueError
        validate(data['slices'])
        return data
    except (ValueError, TypeError):
        raise ConfigError(f'{BASELINE_FILE}: invalid {VERSION} baseline') from None


def history(git_root: Path, commit: str, head: dict, metrics: Metrics) -> list[str]:
    old = repo.read_at(git_root, commit, BASELINE_FILE)
    if old is None:
        if repo.read_at(git_root, commit, SLICES_FILE) is not None:
            return ['trusted base missing baseline']
        if head['slices'] != metrics:
            return ['adoption caps must match measurements']
        return []
    before = read(old)
    failures = []
    for key in ('violations', 'edges'):
        for row in head[key]:
            if row not in before[key]:
                failures.append(f'{key} grew: {row}')
    if before['mode'] == 'block' and head['mode'] != 'block':
        failures.append('block downgraded to report')
    for name, row in before['slices'].items():
        if name not in head['slices']:
            failures.append(f'removed slice: {name}')
            continue
        for key, cap in row.items():
            if number(head['slices'][name][key]) > number(cap):
                failures.append(f'{name} raised {key}')
    for name in head['slices'].keys() - before['slices'].keys():
        if head['slices'][name] != metrics.get(name):
            failures.append(f'{name}: new caps must match measurements')
    return failures


def write(root: Path, init: bool, adopt: bool, metrics: Metrics, edges: set, violations: set) -> str:
    path = root / BASELINE_FILE
    validate(metrics)
    if path.is_symlink() or path.exists() == init:
        raise ConfigError(f'{BASELINE_FILE}: expected {"no" if init else "an"} existing regular baseline')
    blocked = sorted(i for i in violations if i[0] not in DEBT)
    if blocked:
        raise ConfigError(f'resolve unwaivable findings before writing the baseline: {blocked}')
    if init:
        data = {'version': 1, 'measurement_version': VERSION, 'mode': 'report', 'slices': metrics,
                'violations': sorted(violations), 'edges': sorted(edges)}
    else:
        data = read(path.read_text(encoding='utf8'))
        caps = data['slices']
        if caps.keys() - metrics.keys() or (metrics.keys() - caps.keys() and not adopt):
            raise ConfigError('orphan or new slice; review new slices before --adopt-new')
        if violations - set(map(tuple, data['violations'])) or edges - set(map(tuple, data['edges'])):
            raise ConfigError('cannot shrink with new violations or dependencies')
        data.update(violations=sorted(violations), edges=sorted(edges))
        for name, row in metrics.items():
            prior = caps.setdefault(name, row.copy())
            for key, value in row.items():
                if number(value) > number(prior[key]):
                    raise ConfigError(f'{name}: cannot shrink with regressed {key}')
                if key in SHARES and value['num'] >= prior[key]['num']:
                    continue  # Never turn denominator padding into an approved improvement.
                prior[key] = value
    text = json.dumps(data, indent=2, sort_keys=True) + '\n'
    read(text)
    path.write_text(text, encoding='utf8')
    return f'wrote {BASELINE_FILE}: {len(metrics)} slices, {len(violations)} violations, {len(edges)} edges'
