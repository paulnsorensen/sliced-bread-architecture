"""Exercise only the installed Python checker after wiring a fresh Git consumer."""

import json
import shutil
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from test_acceptance import CLI, GIT_ENV, SKILL, sh

VENDOR = 'tools/sliced-bread-guard/sbguard.py'
SERVICE = 'src/poln8r/services/execution/_run.py'
DOMAIN = 'src/poln8r/domain/change_plans/_model.py'
PLAN = 'src/poln8r/arrangement/_plan.py'
SEAM = 'src/poln8r/arrangement/__init__.py'
OSC = 'src/poln8r/transports/_osc.py'
MIX = 'src/poln8r/mix.py'
BASE = 'sbguard-baseline.json'


class Consumer(unittest.TestCase):
    def setUp(self):
        scratch = tempfile.TemporaryDirectory()
        self.addCleanup(scratch.cleanup)
        self.root = Path(scratch.name) / 'consumer'
        shutil.copytree(SKILL / 'fixtures/python-src', self.root)
        sh(self.root, 'git', 'init', '-q', '-b', 'main')
        path = self.root / 'slices.toml'
        policy = path.read_bytes()
        path.unlink()
        self.commit('before')
        path.write_bytes(policy)
        self.command('wire', cli=CLI)
        self.command('generate')
        self.command('baseline', '--init')
        self.commit('adopt')
        self.check()

    def commit(self, message):
        sh(self.root, 'git', 'add', '-A')
        sh(self.root, 'git', 'commit', '-qm', message)

    def command(self, *args, code=0, cli=VENDOR):
        result = sh(self.root, sys.executable, '-I', '-S', str(cli), *args, check=False)
        self.assertEqual(result.returncode, code, result.stdout + result.stderr)
        return result.stdout

    def check(self, code=0, *options):
        return json.loads(self.command('check', '--base', 'HEAD', '--strict', '--json', *options, code=code))

    def append(self, path, text):
        with (self.root / path).open('a') as out:
            out.write(text + '\n')

    def seed(self, path, text, rule):
        src = self.root / path
        original = src.read_text()
        self.append(path, text)
        report = self.check(1)
        self.assertTrue(any(d['id'] == rule and d['file'] == path and d['line'] > 0
                            for d in report['diagnostics']), report['diagnostics'])
        src.write_text(original)

    def test_directions(self):
        for path, statement in [
            (SERVICE, 'from poln8r import cli'),
            (PLAN, 'from ..transports import Osc'),
            (DOMAIN, 'import poln8r.services'),
            (DOMAIN, 'from ... import _overlay'),
            (DOMAIN, 'from ...transports import Osc'),
            (OSC, 'from .. import services'),
            (OSC, 'import poln8r.cli as app'),
            (SERVICE, 'import poln8r.transports'),
            (SERVICE, 'from typing import TYPE_CHECKING\nif TYPE_CHECKING:\n    from ... import cli'),
        ]:
            with self.subTest(statement=statement):
                self.seed(path, statement, 'SB-02')
        self.append(SERVICE, 'from poln8r.domain.change_plans import Plan as Input\nx = Input(2)')
        self.check()

    def replace(self, path, current, new):
        file = self.root / path
        text = file.read_text()
        self.assertIn(current, text)
        file.write_text(text.replace(current, new))

    def assert_rule(self, rule, code=1):
        rows = self.check(code)['diagnostics']
        self.assertIn(rule, [d['id'] for d in rows if d['level'] == 'error'], rows)

    def block(self):
        self.replace(BASE, '"report"', '"block"')
        self.commit('opt into depth blocking')

    def test_integrity(self):
        for statement in [
            'from ...domain import Missing', 'import missing_package', 'from ...unknown import x',
            'from ....... import too_far', 'from ...domain import *',
            'from importlib import import_module as load\nload("poln8r.cli")',
            '__import__(name)', 'import poln8r.domain as d\ngetattr(d, name)',
        ]:
            with self.subTest(statement=statement):
                self.seed(SERVICE, statement, 'SB-00')
        (self.root / BASE).unlink()
        self.append(SERVICE, 'from ...domain import Missing')
        self.command('baseline', '--init', code=2)
        self.assertFalse((self.root / BASE).exists())

    def test_crust(self):
        for statement in [
            'from ...domain.change_plans._model import Plan',
            'from ...domain.change_plans import _model',
            'import poln8r.arrangement as a\na._build(1)',
            'from ... import arrangement as a\na._build(1)',
            'import poln8r.arrangement\npoln8r.arrangement._build(1)',
            'from ...arrangement import _build as build',
        ]:
            with self.subTest(statement=statement):
                self.seed(SERVICE, statement, 'SB-01')
        self.append(SERVICE, 'from ...domain import change_plans as cp\nx = cp.Plan(1)')
        self.check()

    def test_scopes(self):
        self.seed(SERVICE, 'def f():\n    import poln8r.arrangement as a\n    a._build(1)\n'
                  'def g():\n    import math as a', 'SB-01')
        self.seed(SEAM, 'if True:\n    accidental = 1', 'SB-08')
        self.seed(SERVICE, 'import poln8r.domain as d\nd.Missing', 'SB-00')
        self.append(SERVICE, 'import poln8r.domain as d\ndef use(d): return d._local')
        self.check()

    def test_dead_shadow(self):
        before = self.check()['slices']['arrangement']
        self.append(PLAN, 'def size(x):\n    if x: return x')
        self.assertEqual(before, self.check()['slices']['arrangement'])

    def test_method_reachability(self):
        self.replace(PLAN, 'def build(size):', 'def build(size):\n    return Planner().compute(size)\n'
                     '\nclass Planner:\n    def compute(self, size):')
        self.replace(PLAN, '    if size is None:\n        size = 0\n    return Plan(size)',
                     '        if size is None:\n            size = 0\n        return Plan(size)')
        row = self.check()['slices']['arrangement']
        self.assertEqual(row['M10.share'], {'num': 1, 'den': 4})
        self.assertEqual(row['M08.share'], {'num': 1, 'den': 5})

    def test_private_reexport(self):
        self.replace(SEAM, '["plan"]', '["internal", "plan"]')
        self.append(SEAM, 'from . import _plan\ninternal = _plan')
        self.assert_rule('SB-08')
    def test_exports(self):
        for text in [
            'def accidental(): pass', '__all__.append("extra")', '__all__ += ["x"]',
            'from ._plan import build', '__all__ = []',
        ]:
            self.seed(SEAM, text, 'SB-08')
        for names in ['["missing", "plan"]', '["plan", "plan"]', '["_build", "plan"]',
                      '["plan", "alpha"]', 'list(["plan"])']:
            with self.subTest(names=names):
                original = (self.root / SEAM).read_text()
                self.replace(SEAM, '["plan"]', names)
                if 'alpha' in names:
                    self.append(SEAM, 'alpha = 1')
                self.assert_rule('SB-08')
                (self.root / SEAM).write_text(original)

    def test_protocol(self):
        self.seed(OSC, 'from typing import Protocol as Port\nclass Wire(Port): ...', 'SB-11')
        self.seed(OSC, 'import typing as t\nclass Wire(t.Protocol): ...', 'SB-11')

    def test_cycle_and_required(self):
        self.append(PLAN, 'from .. import mix')
        self.seed(MIX, 'from . import arrangement as _arrangement', 'SB-03')
        self.replace(PLAN, 'from ..domain.change_plans import Plan', '')
        self.append('tests/test_plan.py', 'from poln8r.domain.change_plans import Plan')
        self.assert_rule('SB-06')

    def test_test_ownership(self):
        self.seed('tests/test_plan.py', 'from poln8r.domain.change_plans._model import Plan', 'SB-05')
        self.seed(PLAN, 'import tests.test_plan', 'SB-05')
        self.seed('tests/test_plan.py', 'from poln8r import cli', 'SB-02')

    def test_inventory(self):
        for path in ['src/poln8r/extra.py', 'src/poln8r/domain/extra.py',
                     'src/poln8r/domain/new/__init__.py', 'tests/test_extra.py']:
            new = self.root / path
            new.parent.mkdir(exist_ok=True)
            new.touch()
            self.assert_rule('SB-04')
            new.unlink()
        (self.root / DOMAIN).unlink()
        self.assert_rule('SB-04')
        (self.root / DOMAIN).symlink_to(self.root / PLAN)
        self.assert_rule('SB-04')

    def test_drift(self):
        path = '.github/instructions/boundaries.instructions.md'
        self.replace(path, '**/*.py', '*/__init__.py, src/poln8r/services/execution.py')
        self.assert_rule('SB-09')
        self.replace(path, '*/__init__.py, src/poln8r/services/execution.py', '**/*.py')
        self.append('slices.toml', '# map changed')
        self.assert_rule('DRIFT')
        self.command('generate', '--check', code=1)
        self.command('generate')
        self.command('generate', '--check')
        self.check()
        self.append(VENDOR, '# edited')
        self.assert_rule('DRIFT')
        self.command('wire', cli=CLI, code=1)
        self.assertTrue((self.root / VENDOR).read_text().endswith('# edited\n'))

    def test_suppressions(self):
        self.seed(SERVICE, '# sbguard-ignore', 'SB-07')
        self.append('slices.toml', '[[suppress]]\nrule="SB-01"\nfrom="' + SERVICE +
                    '"\nto="' + DOMAIN + ':Plan"\nreason="legacy contract"')
        self.command('generate')
        self.assert_rule('SB-01')
        self.append(SERVICE, 'from ...domain.change_plans._model import Plan')
        self.check()
        self.replace('slices.toml', 'rule="SB-01"', 'rule="SB-00"')
        self.check(2)

    def test_edge_swap(self):
        before = self.check()
        self.replace(SERVICE, 'from ...domain import Port', 'from ... import mix as Port')
        after = self.check(1)
        self.assertEqual(before['slices']['services']['M13.dependencies'],
                         after['slices']['services']['M13.dependencies'])
        self.assertIn('services -> mix', [row['message'] for row in after['diagnostics']
                                          if row['id'] == 'SB-10' and row['level'] == 'error'])
        self.command('baseline', '--shrink', code=2)

    def test_depth(self):
        self.assertEqual(self.check()['slices']['mix']['M08.share'], {'num': 0, 'den': 1})
        self.replace(SEAM, '["plan"]', '["extra", "plan"]')
        self.append(SEAM, 'def extra(x):\n    if x:\n        return x')
        self.append('tests/test_plan.py', 'from poln8r.arrangement import extra\nextra(2)')
        self.append(SERVICE, 'from ...arrangement import extra')
        report = self.check()
        self.assertEqual(report['unused']['arrangement'], [SEAM + ':extra'])
        self.assertEqual(report['slices']['arrangement']['M09.public_surface'], 2)
        self.replace(BASE, '"report"', '"block"')
        errors = {d['id'] for d in self.check(1)['diagnostics'] if d['level'] == 'error'}
        self.assertEqual(errors, {'M08.crust_logic_statements', 'M08.share', 'M09.public_surface',
                                  'M10.crust_complexity', 'M10.share', 'M12.unused_exports'})
        self.append(SERVICE, 'extra(2)')
        self.append(PLAN, 'from .. import mix')
        report = self.check(1)
        self.assertFalse(report['unused']['arrangement'])
        self.assertIn('M13.dependencies', {d['id'] for d in report['diagnostics'] if d['level'] == 'error'})

    def test_denominators(self):
        self.block()
        before = self.check()['slices']['arrangement']
        self.append(PLAN, 'def dead(x):\n    if x: return other(x)\ndef other(x): return dead(x)')
        self.assertEqual(before, self.check()['slices']['arrangement'])
        self.replace(PLAN, '    if size is None:\n        size = 0\n', '')
        self.assertEqual({d['id'] for d in self.check(1)['diagnostics'] if 'denominator-shrink' in d['message']},
                         {'M08.share', 'M10.share'})

    def test_no_offsets(self):
        self.block()
        self.replace(SEAM, 'def plan(size):\n    return _build(size)', 'plan = _build')
        self.append(MIX, 'def _helper(): return 1')
        rows = self.check(1)['diagnostics']
        self.assertTrue(any('arrangement improved' in d['message'] for d in rows))
        self.assertTrue(any('mix regressed' in d['message'] and d['level'] == 'error' for d in rows))

    def test_shrink(self):
        self.block()
        self.command('baseline', '--init', code=2)
        self.replace(SEAM, 'def plan(size):\n    return _build(size)', 'plan = _build')
        self.command('baseline', '--shrink')
        self.check()
        self.commit('lower caps')
        self.replace(SEAM, 'plan = _build', 'def plan(size):\n    return _build(size)')
        self.assert_rule('M08.crust_logic_statements')
        old = (self.root / BASE).read_text()
        self.command('baseline', '--shrink', code=2)
        self.assertEqual(old, (self.root / BASE).read_text())

    def test_history(self):
        self.block()
        path = self.root / BASE
        original = path.read_text()
        for key, value in [('mode', 'report'), ('violations', [['SB-02', SERVICE, OSC]]),
                           ('edges', [['services', 'mix']])]:
            data = json.loads(original)
            data[key] = value
            path.write_text(json.dumps(data))
            self.assert_rule('SB-07')
        data = json.loads(original)
        data['slices']['domain']['M09.public_surface'] += 1
        path.write_text(json.dumps(data))
        self.assert_rule('SB-07')
        del data['slices']['domain']['M09.public_surface']
        path.write_text(json.dumps(data))
        self.check(2)
        path.unlink()
        self.assert_rule('SB-07')

    def test_new_renamed_missing(self):
        self.replace('slices.toml', '"mix"', '"balance"')
        self.command('generate')
        self.assert_rule('SB-07')
        self.command('baseline', '--shrink', '--adopt-new', code=2)
        self.replace('slices.toml', '"balance"', '"mix"')
        self.append('slices.toml', '[[slice]]\nname="empty"\nrole="feature"\npaths=["src/empty.py"]\n'
                    'crust=["src/empty.py"]\nshape="thin-facade"\nmay_depend_on=[]\nrequires=[]')
        self.command('generate')
        self.assert_rule('SB-04')
        self.append('src/empty.py', '__all__ = []')
        self.assert_rule('SB-07')
        self.command('baseline', '--shrink', code=2)
        self.command('baseline', '--shrink', '--adopt-new')
        self.assertEqual(self.check()['slices']['empty']['M10.share'], {'num': 0, 'den': 1})

    def test_review(self):
        self.append(PLAN, 'def big(a,b,c,d,e):\n    if a:\n        if b:\n            if c:\n'
                    '                if d:\n                    return e\n' + '\n' * 300 + '    return a')
        expected = {'R.file_lines', 'R.function_lines', 'R.parameters', 'R.nesting'}
        self.assertEqual({d['id'] for d in self.check()['diagnostics'] if d['level'] == 'review'}, expected)
        self.replace('slices.toml', 'parameters = 4', 'parameters = 5')
        self.command('generate')
        self.assertNotIn('R.parameters', {d['id'] for d in self.check()['diagnostics']})
        review = (self.root / 'tools/sliced-bread-guard/review.md').read_text()
        for i in range(1, 11):
            self.assertIn(f'R-{i:02}', review)

    def test_scalar(self):
        args = ('scalar', '--slice', 'arrangement', '--metric')
        self.assertEqual(self.command(*args, 'M09.public_surface'), '1\n')
        self.assertEqual(self.command(*args, 'missing', code=2), '')
        self.assertEqual(self.command('scalar', '--slice', 'unknown', '--metric', 'M08.share', code=2), '')
        self.append(SERVICE, 'import nowhere')
        self.assertEqual(self.command(*args, 'M08.share', code=2), '')

    def test_wiring(self):
        self.command('check', '--base', 'HEAD~1', '--strict')
        self.assertEqual(json.loads(self.command('detect'))['supported_backend'], 'python')
        self.command('wire', cli=CLI)
        self.assertEqual(self.command('measure', '--json'), self.command('measure', '--json'))
        workflow = (self.root / '.github/workflows/sliced-bread-guard.yml').read_text()
        self.assertIn('github.event.pull_request.base.sha', workflow)
        self.assertNotIn('npm', workflow)
        self.append(SERVICE, 'from poln8r import cli')
        sh(self.root, '.githooks/pre-commit')
        sh(self.root, 'git', 'add', SERVICE)
        self.replace(SERVICE, 'from poln8r import cli', '')
        hook = sh(self.root, '.githooks/pre-commit', check=False)
        self.assertEqual(hook.returncode, 1, hook.stderr)
        self.assertIn('SB-02 ' + SERVICE + ':7', hook.stdout)

    def test_staged_linked_tmpdir(self):
        temp = self.root.parent / 'tmp'
        temp.symlink_to(self.root.parent, target_is_directory=True)
        with patch.dict(GIT_ENV, TMPDIR=str(temp)):
            self.assertEqual(self.check(), self.check(0, '--staged'))
            source = self.root / SERVICE
            source.unlink()
            source.symlink_to('__init__.py')
            sh(self.root, 'git', 'add', SERVICE)
            rows = self.check(1, '--staged')['diagnostics']
            self.assertTrue(any(d['id'] == 'SB-04' and d['file'] == SERVICE for d in rows), rows)

    def test_prove_source_encoding(self):
        seam = self.root / SEAM
        source = ('# coding: latin-1\n_café = 42\n' + seam.read_text()).encode('latin-1')
        seam.write_bytes(source)
        self.commit('latin-1 seam')
        self.check()
        output = self.command('prove')
        self.assertIn('PROVED SB-08 ', output)
        self.assertEqual(seam.read_bytes(), source)

    def test_match_decisions(self):
        self.block()
        for pattern, decisions in [('1', 1), ('1 as item', 1), ('item if item', 1), ('item', 0), ('_', 0)]:
            with self.subTest(pattern=pattern):
                seam = self.root / SEAM
                original = seam.read_text()
                self.append(SEAM, f'match 1:\n    case {pattern}: pass')
                report = self.check(1)
                self.assertEqual(report['slices']['arrangement']['M10.crust_complexity'], 1 + decisions)
                errors = {d['id'] for d in report['diagnostics'] if d['level'] == 'error'}
                self.assertEqual('M10.crust_complexity' in errors, bool(decisions))
                seam.write_text(original)

    def test_import_initialization(self):
        self.append(PLAN, 'if True: _cache = 0\ndef dead(): return 1')
        member = self.check()['slices']['arrangement']
        self.replace(SEAM, 'from ._plan import build as _build', 'from . import _plan')
        self.replace(SEAM, '_build(size)', '_plan.build(size)')
        self.assertEqual(member, self.check()['slices']['arrangement'])
        self.assertEqual(member['M08.share'], {'num': 1, 'den': 5})
        self.assertEqual(member['M10.share'], {'num': 1, 'den': 4})

    def test_import_initialization_scope(self):
        extra = 'src/poln8r/arrangement/_extra.py'
        self.replace('slices.toml', f'"{PLAN}"', f'"{PLAN}", "{extra}"')
        self.append(extra, 'if True: _cache = 0\ndef unused(): return 1')
        self.append(PLAN, 'def dead():\n    from ._extra import unused')
        self.command('generate')
        before = self.check()['slices']['arrangement']
        self.assertEqual(before['M10.share'], {'num': 1, 'den': 3})
        self.replace(PLAN, 'def build(size):', 'def build(size):\n    from ._extra import unused')
        after = self.check()['slices']['arrangement']
        self.assertEqual(after['M08.share'], {'num': 1, 'den': 5})
        self.assertEqual(after['M10.share'], {'num': 1, 'den': 4})
        self.replace(PLAN, '    from ._extra import unused', '    pass')
        self.append(PLAN, 'from typing import TYPE_CHECKING\nif TYPE_CHECKING:\n    pass')
        guarded = self.check()['slices']['arrangement']
        self.replace(PLAN, 'if TYPE_CHECKING:\n    pass',
                     'if TYPE_CHECKING:\n    import poln8r.arrangement._extra as _extra')
        self.assertEqual(guarded, self.check()['slices']['arrangement'])

    def test_measurement_version(self):
        self.assertEqual(self.check()['measurement_version'], 'python-2')
        self.replace(BASE, '"python-2"', '"python-1"')
        self.assertIn('invalid python-2 baseline', self.check(2)['error'])

    def test_class_aliases(self):
        self.append(SERVICE, 'import poln8r.arrangement as a')
        self.seed(SERVICE, 'class C:\n    a = None\n    def f(self): return a._build(1)', 'SB-01')
        self.seed(SERVICE, 'class C:\n    import poln8r.arrangement as b\n'
                  '    def f(self, default=b._build(1)): pass', 'SB-01')
        self.append(SERVICE, 'class D:\n    import poln8r.arrangement as b\n'
                    '    def f(self, a): return a.tag\n    def g(self):\n        a = self\n        return a.tag')
        self.check()

    def test_comprehension_aliases(self):
        self.append(SERVICE, 'import poln8r.arrangement as a')
        for statement in ['[a for a in []]; return a._build(1)', 'return [a._build(1) for x in []]',
                          'return [a for a in a._build(1)]', 'return {x for x in [] if a._build(x)}']:
            with self.subTest(statement=statement):
                self.seed(SERVICE, 'def f():\n    ' + statement, 'SB-01')
        self.seed(SEAM, '[(accidental := x) for x in []]', 'SB-08')
        self.append(SERVICE, 'def use(items): return [a.tag for a in items if a.tag]')
        self.check()

    def test_local_alias_bindings(self):
        self.append(SERVICE, 'import poln8r.arrangement as a\n'
                    'def f():\n    class a: tag = 1\n    return a.tag\n'
                    'def g():\n    def a(): pass\n    return a.__name__\n'
                    'def h():\n    try: pass\n    except Exception as a: return a.args\n'
                    'def i(x):\n    match x:\n        case [*a]: return a.copy()\n'
                    '        case {"k": _, **a}: return a.copy()\n        case a: return a.tag')
        self.check()

    def test_builtin_aliases(self):
        self.append(SERVICE, 'import poln8r.arrangement as a\nimport builtins as b\n'
                    'from builtins import getattr as read')
        for call in ['read(a, "_build")', 'b.vars(a)', 'b.eval(source)', 'b.exec(source)',
                     'fetch = read\nfetch(a, name)', 'run_code = b.eval\nrun_code(source)',
                     'fetch = getattr\nfetch(a, name)', 'loader = b.__import__\nloader(name)']:
            with self.subTest(call=call):
                self.seed(SERVICE, call, 'SB-00')
        self.append(SERVICE, 'read(object(), "tag", None)')
        self.check()

    def test_prove(self):
        output = self.command('prove')
        for i in range(12):
            self.assertIn(f'PROVED SB-{i:02} ', output)

    def test_alias_assignments(self):
        self.seed(SERVICE, 'import poln8r.arrangement as a\nalias = a\nalias._build(1)', 'SB-01')
        self.seed(SERVICE, 'import importlib\nloader = importlib.import_module\nloader(name)', 'SB-00')

    def test_role_overrides(self):
        self.replace('slices.toml', '["domain", "arrangement", "mix"]',
                     '["domain", "arrangement", "mix", "cli", "transports"]')
        self.command('generate')
        self.seed(SERVICE, 'import poln8r.transports', 'SB-02')
        self.seed(SERVICE, 'from poln8r import cli', 'SB-02')
        self.replace('slices.toml', 'composition_roots = ["src/poln8r/cli.py"]', 'composition_roots = []')
        self.command('generate')
        self.assert_rule('SB-02')

    def test_invalid_ownership(self):
        self.replace('slices.toml', '"tests/test_domain.py"', '"' + PLAN + '"')
        self.assertIn('overlap', self.check(2)['error'])

    def test_adoption_debt(self):
        self.append(SERVICE, 'from ...domain.change_plans._model import Plan')
        path = self.root / BASE
        path.unlink()
        self.command('baseline', '--init')
        self.assert_rule('SB-07')
        self.command('check', '--base', 'HEAD~1', '--strict')
        self.commit('known violation')
        self.assertIn('known', {r['level'] for r in self.check()['diagnostics']})
        self.replace(SERVICE, 'from ...domain.change_plans._model import Plan', '')
        self.assert_rule('SB-01')
        self.command('baseline', '--shrink')
        self.check()

    def test_held_share(self):
        before = json.loads((self.root / BASE).read_text())
        self.replace(PLAN, 'return Plan(size)', 'if size > 100:\n        size = 100\n    return Plan(size)')
        self.command('baseline', '--shrink')
        self.assertEqual(before, json.loads((self.root / BASE).read_text()))

    def test_invalid_measurements(self):
        data = json.loads((self.root / BASE).read_text())
        for value in [None, -1, True, {'num': 1, 'den': 0}, {'num': 3, 'den': 2}]:
            data['slices']['domain']['M10.share'] = value
            (self.root / BASE).write_text(json.dumps(data))
            self.assertIn('invalid', self.check(2)['error'])

    def test_untracked_vendor_file(self):
        self.append('tools/sliced-bread-guard/production.py', 'import poln8r.cli')
        self.assert_rule('SB-04')

    def test_host_spine(self):
        host = 'src/poln8r/_overlay/__init__.py'
        self.replace('slices.toml', host, 'host.py')
        (self.root / host).rename(self.root / 'host.py')
        self.command('generate')
        self.check()
        self.seed(DOMAIN, 'import host', 'SB-02')

    def test_declared_but_unbound(self):
        self.replace(SEAM, '["plan"]', '["missing", "plan"]')
        self.append(SEAM, 'missing: int')
        self.assert_rule('SB-08')

    def test_no_generated_bytecode_in_consumer(self):
        self.assertNotIn('__pycache__', sh(self.root, 'git', 'ls-files').stdout)

    def test_path_only_spines(self):
        scripts = ['.agents/skills/poln8r-clip-to-zero/scripts/audit.py',
                   'spikes/ableton-capability-spike/run_probe.py',
                   'spikes/ableton-invariant-probe/run_probe.py']
        self.append('slices.toml', '[[spine]]\nname = "tools"\nrole = "overlay"\n'
                    f'paths = {json.dumps(scripts)}\nmay_depend_on = []')
        for path in scripts:
            (self.root / path).parent.mkdir(parents=True)
            self.append(path, 'import sys')
        self.command('generate')
        self.check()
        for path in scripts:
            self.seed(path, 'import poln8r.cli', 'SB-02')
        self.seed(scripts[0], 'from . import missing', 'SB-00')
        self.append('spikes/ableton-capability-spike/extra.py', '')
        self.assert_rule('SB-04')

    def test_reference_files(self):
        raw = '.cheese/research/algorhythm/roex-matchering-gap-survival/raw'
        paths = [f'{raw}/matchering-{name}.py' for name in ('core', 'hyrax', 'setup')]
        (self.root / raw).mkdir(parents=True)
        for path in paths:
            self.append(path, 'from .missing import reference')
        self.replace('slices.toml', 'external = []', f'external = []\nreference_files = {json.dumps(paths)}')
        self.command('generate')
        self.check()
        self.append(paths[0], '# new snapshot')
        self.assert_rule('DRIFT')
        self.command('generate')
        self.append(f'{raw}/unowned.py', '')
        self.assert_rule('SB-04')
        (self.root / f'{raw}/unowned.py').unlink()
        snapshot = self.root / paths[0]
        snapshot.unlink()
        self.assert_rule('SB-04')
        snapshot.symlink_to(self.root / paths[1])
        self.assert_rule('SB-04')

    def test_reference_boundaries(self):
        config = self.root / 'slices.toml'
        original = config.read_text()
        for path in ('src/poln8r/not-code.py', 'tests/not-code.py', 'misc/importable.py',
                     'raw/*.py', '../raw/a-b.py', 'data/a-b.txt'):
            with self.subTest(path=path):
                config.write_text(original.replace('external = []', f'external = []\nreference_files = ["{path}"]'))
                self.assertIn('reference_files', self.check(2)['error'])
        config.write_text(original)
        self.replace('slices.toml', 'external = []', 'external = []\nreference_files = ["raw/a-b.py"]')
        self.append('slices.toml', '[[spine]]\nname = "data"\nrole = "overlay"\n'
                    'paths = ["raw/a-b.py"]\nmay_depend_on = []')
        self.assertIn('reference_files', self.check(2)['error'])

    def test_pytest_roots(self):
        paths = ['tests/fixtures/__init__.py', 'tests/fixtures/overlay_callbacks.py',
                 'tests/acceptance/conftest.py', 'tests/acceptance/test_flow.py']
        for path in paths:
            (self.root / path).parent.mkdir(parents=True, exist_ok=True)
            self.append(path, 'helper = 1')
        self.replace('slices.toml', '"tests/test_plan.py"', '"tests/test_plan.py", ' + json.dumps(paths)[1:-1])
        self.replace('slices.toml', 'external = []', 'external = []\ntest_roots = ["tests", "tests/acceptance"]')
        self.append('tests/test_plan.py', 'import fixtures.overlay_callbacks as cb\nassert cb.helper')
        self.append('tests/acceptance/test_flow.py', 'from conftest import helper\nassert helper')
        self.command('generate')
        self.check()
        self.seed(PLAN, 'from conftest import helper', 'SB-05')
        self.seed(PLAN, 'import fixtures.overlay_callbacks', 'SB-05')
        self.seed('tests/acceptance/test_flow.py', 'from conftest import missing', 'SB-00')
        self.replace('slices.toml', '"tests/acceptance"]', '"tests/missing"]')
        self.assert_rule('SB-04')
        self.replace('slices.toml', '"tests/missing"]', '"tests/acceptance"]')
        self.replace('slices.toml', '"tests/test_plan.py"', '"tests/test_plan.py", "tests/conftest.py"')
        self.append('tests/conftest.py', 'helper = 2')
        self.command('generate')
        self.assert_rule('SB-04')

    def test_test_root_boundaries(self):
        self.replace('slices.toml', 'external = []', 'external = []\ntest_roots = ["src/tests"]')
        self.assertIn('test_roots', self.check(2)['error'])
        self.replace('slices.toml', '"src/tests"', '"support"')
        self.replace('slices.toml', 'paths = ["src/poln8r/_overlay/__init__.py"]',
                     'paths = ["src/poln8r/_overlay/__init__.py", "support/run.py"]')
        (self.root / 'support').mkdir()
        self.append('support/run.py', 'import sys')
        self.command('generate')
        self.assert_rule('SB-04')

    def test_invalid_module_paths(self):
        for path in ('tests/test_plan.py', 'src/poln8r/_overlay/__init__.py'):
            invalid = path.replace('.py', '-invalid.py')
            self.replace('slices.toml', path, invalid)
            (self.root / path).rename(self.root / invalid)
            self.command('generate')
            self.assert_rule('SB-04')
            self.replace('slices.toml', invalid, path)
            (self.root / invalid).rename(self.root / path)

    def test_host_imports(self):
        song = 'src/poln8r/_overlay/song.py'
        sibling = 'src/poln8r/_overlay/handler.py'
        host = 'src/poln8r/_overlay/__init__.py'
        self.replace('slices.toml', f'"{host}"', f'"{host}", "{song}"')
        statement = 'from .handler import AbletonOSCHandler'
        self.append(song, f'{statement}\nclass Song(AbletonOSCHandler): pass')
        self.command('generate')
        self.assert_rule('SB-00')
        self.append('slices.toml', f'[python.host_imports]\n"{song}" = [".handler:AbletonOSCHandler"]')
        self.command('generate')
        self.check()
        self.commit('review deployment binding')
        self.assertIn('PROVED SB-06 ', self.command('prove'))
        self.seed(song, 'from .handler import Another', 'SB-00')
        self.seed(host, statement, 'SB-00')
        self.seed(song, 'from poln8r._overlay.handler import AbletonOSCHandler', 'SB-00')
        self.replace(song, statement, '')
        self.assert_rule('SB-00')
        self.replace(song, 'class Song', statement + '\nclass Song')
        self.append(sibling, 'class AbletonOSCHandler: pass')
        self.replace('slices.toml', f'"{host}"', f'"{host}", "{sibling}"')
        self.command('generate')
        self.assert_rule('SB-00')
        self.replace('slices.toml', f'"{song}" = [', f'"{PLAN}" = [')
        self.assertIn('host_imports', self.check(2)['error'])

    def test_root_module_exports(self):
        self.append(MIX, 'import hashlib, os\nfrom typing import Callable\nfrom pathlib import Path as File')
        self.assertEqual(self.check()['slices']['mix']['M09.public_surface'], 0)
        self.seed(SERVICE, 'from poln8r.mix import hashlib', 'SB-01')
        self.seed(MIX, 'from typing import Any as Any', 'SB-08')
        self.seed(MIX, 'def public(): pass', 'SB-08')
        self.seed(MIX, 'class File: pass', 'SB-08')
        self.replace(MIX, '__all__ = []', '__all__ = ["Callable", "File"]')
        self.assertEqual(self.check()['slices']['mix']['M09.public_surface'], 2)
        self.replace(MIX, '["Callable", "File"]', '["Callable", "File", "os"]')
        self.assert_rule('SB-08')

    def test_package_reexport(self):
        self.append(SEAM, 'from ._plan import build')
        self.replace(SEAM, '["plan"]', '["build", "plan"]')
        self.check()
        self.replace(SEAM, '["build", "plan"]', '["plan"]')
        self.assert_rule('SB-08')

    def test_type_only_stub(self):
        overlay = 'src/poln8r/_overlay'
        song, contracts = f'{overlay}/song.py', f'{overlay}/_host_contracts.py'
        self.replace('slices.toml', f'"{overlay}/__init__.py"',
                     f'"{overlay}/__init__.py", "{song}", "{contracts}"')
        self.append(contracts, 'raise ImportError("typing only")')
        binding = 'from ._host_contracts import Live, _Clip, _Value'
        self.append(song, 'from __future__ import annotations\nfrom typing import TYPE_CHECKING\n'
                    'if TYPE_CHECKING:\n    ' + binding + ', Handler\nelse:\n    import Live\n'
                    '    from .handler import Handler\nclass Song(Handler):\n    clip: _Clip')
        self.replace('slices.toml', 'external = []', 'external = ["Live"]')
        self.append('slices.toml', f'[python.host_imports]\n"{song}" = [".handler:Handler"]')
        self.command('generate')
        self.assert_rule('SB-00')
        self.append(contracts + 'i', 'class Live: ...\nclass _Clip: ...\n_Value: int\nclass Handler: ...')
        self.commit('include tracked type declarations')
        self.check()
        self.seed(song, binding, 'SB-00')
        self.seed(song, 'if TYPE_CHECKING:\n    from ._host_contracts import Missing', 'SB-00')
        self.seed(song, 'if TYPE_CHECKING:\n    pass\nelse:\n    ' + binding, 'SB-00')
        self.seed(song, 'TYPE_CHECKING = True', 'SB-00')
        self.seed(SERVICE, 'from typing import TYPE_CHECKING\nif TYPE_CHECKING:\n'
                  '    from poln8r._overlay._host_contracts import Live', 'SB-02')
        self.replace(song, 'from typing import TYPE_CHECKING\nif TYPE_CHECKING:',
                     'import typing as t\nif t.TYPE_CHECKING:')
        self.check()
        (self.root / (contracts + 'i')).unlink()
        self.assert_rule('SB-00')
        self.check(0, '--staged')

    def test_optional_import(self):
        self.append(SERVICE, 'from importlib import import_module as load\n'
                    'ocr = load("rapidocr_onnxruntime").RapidOCR')
        self.assert_rule('SB-00')
        self.replace('slices.toml', 'external = []', 'external = ["rapidocr_onnxruntime"]')
        self.command('generate')
        self.check()
        self.seed(SERVICE, 'load(name)', 'SB-00')
        self.seed(SERVICE, 'load("rapidocr_onnxruntime.sub")', 'SB-00')
        self.seed(SERVICE, 'load("rapidocr_onnxruntime", "foo")', 'SB-00')
        self.seed(SERVICE, '__import__("rapidocr_onnxruntime")', 'SB-00')
        self.append('src/rapidocr_onnxruntime.py', 'class RapidOCR: pass')
        self.replace('slices.toml', '"src/poln8r/_overlay/__init__.py"',
                     '"src/poln8r/_overlay/__init__.py", "src/rapidocr_onnxruntime.py"')
        self.command('generate')
        self.assert_rule('SB-00')
