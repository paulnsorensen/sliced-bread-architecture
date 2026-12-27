# Depth ratchet

The `sliced-bread-depth-ratchet` skill measures six depth numbers for each slice and compares them with a committed baseline. This page records why the tool works as it does and which traps to avoid. The skill lives in `skills/sliced-bread-depth-ratchet/`. This standalone tool measures TypeScript. Python depth runs inside the vendored `sbguard` CLI, without Node.

## Why it exists

[[research/architecture-metrics-tooling/deterministic-vs-llm-checks]] shows that the depth numbers need no LLM. The `sliced-bread-depth` skill stays the judgement pass. The ratchet owns only the deterministic subset. The boundary half is [[architecture/sliced-bread-guard]]. Both tools read the same `slices.toml`.

## Python depth and blocking

The Python guard measures M08 crust logic and M10 crust complexity as counts and exact shares, M09 public slots, M12 unused slots and M13 outgoing dependency count. It compares every key separately per slice. Python depth regressions block CI only in block mode. Missing caps, drift or a new dependency identity fail even in report mode. A zero total yields 0/1. The Python baseline uses measurement version `python-2`, not TypeScript caps.

Python depth version `python-2` counts a constrained `case 1 as item:` as a decision for M10. For M08 and M10, a reachable direct import includes module initialization whether it imports the module or a member. A dead function’s import does not initialize the target. Remeasure draft `python-1` results before adoption; the checker rejects older caps.

Only production .py files count. Static reachability keeps dead named helpers out of the denominator but cannot infer arbitrary dispatch. The Python shrink command holds denominator-only improvements for review. See `skills/sliced-bread-guard/scripts/sbguard_lib/pydepth.py:79` and `pybaseline.py:63`.

## Design decisions

- **Report mode by default.** [[architecture/growth-signals-advisory]] makes numeric growth thresholds advisory. The default mode prints regressions and exits 0. A human sets `"mode": "block"` in `depth-ratchet.json` to opt in. A block compares a slice only with its own baseline, never with a fixed number. A block is therefore a local regression policy, not doctrine enforcement.
- **Per-slice keys, not sums.** A summed total hides a regression in one slice when another slice improves. Each slice has its own cap for each key.
- **Numerators beside shares.** Padding the internals lowers a share with no crust change. The numerator caps block the crust growth that the padding hides.
- **Logical statements, not lines.** Reformatting and file splits change no number. Dead internal code is not in a denominator, so padding with dead code gains nothing. Dead crust code stays counted.
- **Caps only tighten.** `tighten` lowers a cap after a real improvement. No command raises a cap. A human edits the file and gives a reason in the pull request.
- **Held denominator gains.** A share can fall only because internal code grew. `tighten` holds such a gain until a human passes `--accept-denominator-gains`. An agent must not pass it. The reason is that a cap set from reachable padding would later block removal of the padding.
- **A version guard.** A definition change that moves a number increments `MEASUREMENT_VERSION`. The tool then refuses the old baseline until a human re-baselines.
- **M12 counts spine importers.** `app/` is the main consumer of a crust. Without spine nodes, every export that only `app/` uses would count as unused.

## Gotchas

- A share can rise after a simplification. `check` then reports a regression with a `denominator-shrink` diagnostic. A human can raise the cap.
- Module-level code leaves M08 and M10. The catalog reports it as `module_init` so a reviewer can see logic that moved there.
- Reachable padding stays live. A never-called crust helper keeps the internal code that it references live. The tool cannot see this padding.
- JavaScript and declaration files are not measured. The `coverage` record names them and the dynamic accesses that add no edges. An agent must name them in its summary.
- A crust file that uses `export =` is an input error (exit 2).
- `slices.toml` and `depth-ratchet.json` need CODEOWNERS and required code-owner review. No command verifies that a human approved a change. `diff-baseline` lists loosening for the reviewer and does not approve it.
- Distribution follows [[architecture/skill-distribution]].

_Source: `skills/sliced-bread-depth-ratchet/SKILL.md` and `references/metrics.md`; commit 2a27848 (#71); `skills/sliced-bread-guard/references/python.md` · Updated: 2026-12-26 · Supersedes: draft python-1 measurement rules_
