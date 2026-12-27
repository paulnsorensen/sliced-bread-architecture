# Python guard and depth ratchet

Python 3.11+ and Git are the only runtime dependencies. Run with a Python version that parses the consumer's syntax.
The [synthetic src-layout consumer](../fixtures/python-src/slices.toml) illustrates nested packages, a root module, private implementation files, a CLI composition root and a host overlay. It is not an inventory of a live project.

## Install, update and verify

Obtain a reviewed checkout of this repository. Set `GUARD` to its absolute `skills/sliced-bread-guard` path. From the consumer's Git root:

1. Run `python3 "$GUARD/scripts/sbguard.py" detect`. Inspect existing checkers, CI and hooks. Detection is a hint, not an ownership decision.
2. Draft [the map](#map), name the reviewers and agree on the production and test boundaries. **Stop for explicit human approval** before changing guards, wiring a hook, creating exceptions, adopting existing debt or switching depth to blocking. A map and baseline land together in one adoption commit.
3. With approval, install from that checkout. Review the file diff, measurements and every proposed debt identity before committing.

```sh
python3 "$GUARD/scripts/sbguard.py" wire
guard=tools/sliced-bread-guard/sbguard.py
python3 "$guard" generate
python3 "$guard" generate --check
python3 "$guard" measure --json
python3 "$guard" baseline --init
python3 "$guard" check --base HEAD --strict
```

Commit the map, review instructions, generated `sbguard-python.json`, `sbguard-baseline.json`, vendored directory, workflow and hook changes. Require the CI job and code-owner approval. Merge [CODEOWNERS](../templates/CODEOWNERS) with existing rules, substitute real owners and include project-specific review paths and dependency files. The manifest records ownership, a config digest and hashes of the installed CLI, library, review checklist, workflow and hook when present. It detects drift, not malicious edits to the checker itself. Protect those inputs and the manifest together.

`wire` never replaces different content. For updates, run it again from the reviewed new version. Inspect each conflict, merge the named source manually, remove obsolete vendor files only after review, regenerate and check against the previous trusted commit. Do not reinitialize the baseline. Run the existing consumer gates too. A measurement-version change needs a separate reviewed migration.

The [workflow](../templates/python-guard.yml) fetches history and checks the event's PR base or push-before SHA with `--strict`; missing history is an error. Locally use `check --staged --base HEAD` in the existing hook manager, or explicitly approve and activate the supplied hook with `git config core.hooksPath .githooks`. Local HEAD only protects uncommitted changes. It cannot replace a trusted CI base.

On a clean adoption commit, run `python3 "$guard" prove`. It mutates a disposable worktree, asks for the specific blocking ID and checks restoration. A missing probe site (e.g. no adapter or no allowed but absent dependency) reports NOT PROVED, never success. The [acceptance suite](../tests/test_python.py) also seeds individual metric regressions. Run it from the architecture checkout:

```sh
python3 -m unittest discover -s skills/sliced-bread-guard/tests -p test_python.py -v
```

Each case wires a fresh Git consumer. Checks run through the installed CLI with isolated Python and no site packages. No global skills, Node, package installation or consumer imports are needed.

## Map

Start with [slices.toml](../fixtures/python-src/slices.toml) and the [common schema](slices-toml.md).
Use `language = "python"`. List exact repository-relative `.py` paths for each slice and spine. Include each package initializer, root module, private file, entrypoint, overlay and test. The source root is an import directory such as `src`, not the package directory. No ignore list. Slice production belongs under that root. Explicit spine files may live outside it, for example a host overlay or launcher imported relative to the repository root. Tests belong outside it and match `test_patterns`. The inventory covers Git-tracked and non-ignored untracked Python files except guard implementation files. Staged checks use only the index. Ignored untracked files, generated runtime modules, native extensions and stubs are not Python sources for this backend.

A script such as `spikes/adapter-probe/run_probe.py` is not a dotted module. Give it an exact spine path outside the source root. The guard analyzes each script by path, including its outgoing imports. It does not invent a module name from the basename or resolve relative imports for it.

Optional fields in `[python]`:

```toml
test_roots = ["tests", "tests/acceptance"]
reference_files = [".research/raw/upstream-core.py", ".research/raw/upstream-setup.py"]

[python.host_imports]
"src/poln8r/_overlay/song.py" = [".handler:AbletonOSCHandler"]
```

- `test_roots` adds aliases for owned test files. For example, `tests/fixtures/data.py` resolves as `fixtures.data` and `tests/acceptance/conftest.py` as `conftest`. Keep each helper and its tests in the same node. Production imports of tests still fail. Roots cannot overlap the source root, contain production code or be empty. Ambiguous names fail instead of relying on pytest's runtime search order.
- `reference_files` is an exact inventory of unshipped third-party snapshots, **not executable scripts**. A reviewer must verify this distinction. Only non-importable repository-relative `.py` paths outside the source root, test patterns, test roots and node paths qualify. No globs or links. The manifest hashes the bytes instead of parsing them. Check snapshot changes before regenerating. Missing snapshots and unowned siblings fail.
- `host_imports` names a binding supplied at deployment, here `from .handler import AbletonOSCHandler`. Only a non-test overlay spine can declare one. Each entry covers exactly one source path, one relative sibling and one symbol. Another file, another symbol or an absolute import gets no exemption. A stale entry or a local module or package at the same name fails SB-00. Verify the real host separately.

Other map fields:

- List every public module or package seam in `crust`, including nested seams. No underscore-prefixed path components except `__init__.py`. A spine exposes no public imports.
- Each seam needs one sorted, literal `__all__` with all public definitions. In a package initializer, public imports are re-exports. In a module such as `mix.py`, plain imports are implementation details unless listed in `__all__` or marked with a redundant alias (`from typing import Callable as Callable`). Marked re-exports must also appear in `__all__`. Other slices cannot access unlisted imports. Do not re-export whole modules or private symbols.
- Declare a `role` for each node: `domain`, `feature`, `service`, `adapter`, `composition`, `entrypoint` or `overlay`. The map's `may_depend_on` is an upper bound. Roles narrow it further. Only files in `python.composition_roots` (entrypoint or composition owners) can import another node's concrete adapters. No incoming entrypoint imports. Keep exceptional host code in an explicit node, not an ignore pattern.
- Set `python.external` to reviewed third-party top-level import names. The interpreter's standard library and these names are trusted at the top level. No package installation, member validation or inference of third-party side effects. All project imports must resolve locally.
- In `[python.review]`, map each instructions file to the nodes it must cover. Use one comma-separated `applyTo:` line in Markdown front matter between `---` lines. Each glob must match production and the union must cover every production file of those nodes. Use an empty table only when there are no path-specific instructions. The check does not interpret review prose.
- Optional integer `[python.limits]` entries set advisory thresholds. Defaults are in the matrix. Counts include blank lines in file/function spans and all declared parameters, including receivers and variadics. Nesting counts branches, loops, context managers, try and match inside each function.

## Reports and ratchet

`measure --json` reports current findings without baseline waivers. `check --base REF --strict --json` returns sorted diagnostics, unused export slots, production edges and a row per slice. Exit 0 passes, 1 means violations or drift, 2 means invalid setup or missing input. Never treat an error as an empty graph. For a single value to minimize in a hill-climb, use:

```sh
python3 tools/sliced-bread-guard/sbguard.py scalar --slice arrangement --metric M08.share
```

This measures the working tree, not a cached report. It prints one number only on success. Reject nonzero exits; never substitute zero. Run the full check separately.

Architecture violations block in both modes. Adoption can record exact existing SB-01/02/03/05/06/11 identities. A later change cannot add debt, add baseline edge identities, raise caps, remove slices or downgrade block to report. For a reviewed exception add a `[[suppress]]` with exact `rule`, `from`, `to` (as printed) and substantive `reason` including owner and removal condition. SB-10 uses node names, not files. A new dependency can need both a direction decision and an edge exception. This never exempts depth growth. Map changes raise a POLICY review notice; CI cannot authenticate the approving human. Never add inline waivers.

Depth starts in `report`. After approval change `mode` in the baseline to `block`. Each metric compares separately to its own slice cap. Shares compare exact fractions, with zero total represented by 0/1. A smaller denominator can cause a real regression. Review improvements, then run `baseline --shrink` and inspect the diff. It drops stale debt and arrows and tightens caps without accepting denominator-only gains. New slices require `--shrink --adopt-new` with measured caps, not slack. Renames or removals fail closed; keep a stable logical name when moving files. An intentional identity change needs an independently reviewed migration, not a reset. Strict CI fails stale exceptions and edges.

### Measurement boundary

`python-2` counts production AST statements, excluding imports, pass, constant expressions, definition headers and simple module data declarations. Lambdas count as logic. Complexity counts function/lambda entries, branches, loops, handlers, Boolean continuations, comprehension generators and filters, and non-default match cases. `case 1 as item:` counts like `case 1:`. An unguarded wildcard or bare capture contributes no decision.

Both shares use all crust code plus statically reachable implementation units in the slice. Roots include seams, their definitions and spine code. Direct calls, imports, named references and simple constructor or self method references link units. A reachable direct import links the target module’s initialization once, whether it imports a member or the module. Recognized type-only imports do not add that link. An isolated function or mutually recursive dead cluster cannot dilute the denominator.

If you measured with the draft `python-1`, regenerate the manifest and remeasure before adoption. The new checker rejects the old caps. Compare both reports and review the changes to M08, M10 and alias resolution before approving a baseline. Do not relabel a baseline or reset approved debt.

This is static evidence, not runtime reachability. Conditional execution, closures, indirect dispatch, arbitrary aliases, string annotations, decorators, generated bindings and data flow through containers can over- or under-count. M12 counts syntactic external production references and explicit re-exports, not bare unused imports or tests. Keep typing, dead-code, coverage, installed-package and acceptance gates. Check live consumers before removing an export. Import analysis includes type-only and function-local imports, package attributes, normal aliases and direct module assignments. Star imports, recognized reflection and computed imports fail closed. Arbitrary reflection, import hooks, implicit parent initialization, plugin loading and dynamic code hidden behind wrappers require review.

- A companion `.pyi` can supply top-level class, function and variable declarations for direct `from` imports in a module-level `if TYPE_CHECKING:` or `if typing.TYPE_CHECKING:` body. Import the flag or module from `typing` first. The owned `.py` still defines the edge and all runtime bindings. Stubs are not independent modules or runtime exports. The guard does not check the imports inside stubs or prove that type-only names are never used at runtime. Keep the consumer's type checker.
- `importlib.import_module("rapidocr_onnxruntime")` is allowed only for a single literal top-level name in `python.external` with no local module or package of that name. This does not verify installation. Computed arguments, extra arguments, submodules and `__import__` still fail.

## Check matrix

Implementation names refer to [sbguard_lib](../scripts/sbguard_lib). Each fixture starts with the passing [consumer](../fixtures/python-src). The negative column names a mutation and the matching `test_` method in [test_python.py](../tests/test_python.py). Diagnostics contain ID, file, line and detail. Configuration and baseline failures can point at the file rather than a specific AST node. **Gate** means block unless an eligible identity is already approved. **Depth** means report or block on growth. **Review** never blocks mechanically.

| ID                         | Implementation                        | Passing example                               | Rejected or flagged example (test)                                                               | Diagnostic / gate                        |
| -------------------------- | ------------------------------------- | --------------------------------------------- | ------------------------------------------------------------------------------------------------ | ---------------------------------------- |
| SB-04                      | pyproject.inventory                   | Nested change_plans, mix, CLI and host listed | New root, package, file, test or missing owner (inventory, untracked_vendor_file)                | Unmapped, stale or linked path; block    |
| SB-04, SB-02               | pyproject.inventory                   | Two spine scripts with the same name          | Unowned sibling or forbidden CLI dependency (path_only_spines)                                   | Unmapped or forbidden target; gate       |
| SB-04, DRIFT               | model._inventory_paths, pyguard       | Exact raw snapshots                           | Code, glob, link, missing or changed snapshot (reference_boundaries, reference_files)            | Invalid policy or inventory drift; block |
| SB-04, SB-05               | pyproject._test_aliases               | Test imports fixtures and conftest            | Stale root or production use (pytest_roots, test_root_boundaries, invalid_module_paths)          | Invalid root, alias or test edge; gate   |
| SB-04                      | model.parse, _python                  | One owner per path                            | Same planner owned twice (invalid_ownership)                                                     | Overlap; setup error                     |
| DRIFT                      | pyguard._render                       | Generated from installed inputs               | Change map or CLI without generating (drift)                                                     | Manifest mismatch; block                 |
| SB-09                      | pyproject._reviews                    | Recursive paths cover services                | Old service path or missed nested file (drift)                                                   | Stale or missing applyTo; block          |
| SB-00                      | `pyimports._imports`, `_access`       | Absolute and relative Plan imports            | Missing project name, alias member, bad relative or unknown external (integrity, scopes)         | Unresolved; no baseline                  |
| SB-00                      | pyimports._inspect                    | Static named import                           | Star, dynamic or reflective call (integrity, alias_assignments, builtin_aliases)                 | Star, dynamic or reflection; no baseline |
| SB-00                      | pyimports._host_import                | Exact overlay sibling import                  | Wrong caller, wrong symbol, stale entry or local shadow (host_imports)                           | Invalid host binding; block              |
| SB-00                      | pyimports._type_imports               | Stub name in TYPE_CHECKING branch             | Missing stub, runtime import or rebound guard (type_only_stub)                                   | Unresolved import; block                 |
| SB-00                      | pyimports._literal_external           | Reviewed literal optional dependency          | Local shadow, computed name or unlisted module (optional_import)                                 | Dynamic import; block                    |
| SB-01                      | pyimports._edge                       | Nested public change_plans.Plan               | Direct private module import (crust)                                                             | Deep file; gate                          |
| SB-01                      | pyimports._access                     | Public package alias                          | Arrangement._build via package, local alias or assignment (crust, scopes, alias_assignments)     | File and private member; gate            |
| SB-01                      | pyproject.scope_nodes                 | Local binding (local_alias_bindings)          | Private alias in a method or comprehension (class_aliases, comprehension_aliases)                | File and private member; gate            |
| SB-02                      | pyimports._forbidden                  | Domain uses its own model                     | Domain imports services, overlay or transport (directions)                                       | Forbidden target; gate                   |
| SB-02                      | pyimports._forbidden                  | Transport implements port                     | Transport imports service or CLI (directions)                                                    | Forbidden target; gate                   |
| SB-02                      | pyimports._forbidden                  | Planner uses Plan; service takes Port         | Arrangement or service imports Osc (directions, role_overrides)                                  | Concrete dependency; gate                |
| SB-02                      | pyimports._forbidden                  | CLI wires Osc                                 | Unlisted composition file wires Osc (role_overrides)                                             | Forbidden adapter; gate                  |
| SB-02                      | pyimports._forbidden                  | CLI calls service                             | Service imports CLI, even under TYPE_CHECKING (directions)                                       | Incoming entrypoint; gate                |
| SB-03                      | gate.graph_rules                      | One-way service to planner                    | Arrangement and mix import each other (cycle_and_required)                                       | Production cycle edges; gate             |
| SB-05                      | pyimports._edge                       | Own test uses internal Plan                   | Other test deep imports or production imports test (test_ownership)                              | Wrong owner; gate                        |
| SB-06                      | gate.graph_rules                      | Planner requires and uses domain              | Only test retains import (cycle_and_required)                                                    | Missing required arrow; gate             |
| SB-07                      | pyimports.analyze, pyguard._check     | Exact reasoned exception matches              | Inline marker or stale suppression (suppressions)                                                | Marker blocks; stale blocks in strict    |
| SB-07                      | pybaseline.history                    | Existing debt shrinks                         | New debt, looser cap, mode downgrade or replacement baseline (history, adoption_debt)            | Trusted-base discrepancy; block          |
| SB-07                      | pybaseline.validate, pyguard._compare | Empty new slice explicitly adopted            | Missing, invalid, orphan or renamed metrics (new_renamed_missing, invalid_measurements, history) | Missing caps or invalid baseline; block  |
| SB-08                      | pyimports._surface                    | Sorted, complete literal `__all__`            | Duplicate, unordered, missing, conditional, private, unknown or mutated name (exports, scopes)   | Export mismatch; block                   |
| SB-08                      | `pyimports._inspect`, `_imports`      | Re-export public Plan                         | Alias private module into public API (private_reexport)                                          | Module or private re-export; block       |
| SB-08                      | pyimports._bindings                   | Ordinary imports in mix.py                    | Missing public definition or re-export (root_module_exports, package_reexport)                   | Export mismatch; block                   |
| SB-10                      | pyguard._check                        | Established services to domain                | Replace domain with mix at same count (edge_swap)                                                | New node pair; gate                      |
| SB-11                      | pyimports._inspect                    | Domain defines Port                           | Adapter defines aliased typing.Protocol (protocol)                                               | Adapter owns Protocol; gate              |
| M09.public_surface         | pydepth.measure                       | One arrangement slot                          | Export extra (depth)                                                                             | Increased slots; depth                   |
| M12.unused_exports         | pyimports._access, pydepth.measure    | Service calls extra                           | Only test calls it, production merely imports (depth)                                            | Unused slots by path and name; depth     |
| M08.crust_logic_statements | pydepth._logic                        | Delegate to build                             | Add branching helper (depth, shrink)                                                             | More seam statements; depth              |
| M08.share                  | pydepth.Units                         | Live planner method (method_reachability)     | Remove implementation logic (denominators)                                                       | Higher logic fraction; depth             |
| M10.crust_complexity       | pydepth._decisions                    | Delegate or unguarded capture                 | Add conditional or constrained match (depth, match_decisions)                                    | More decisions; depth                    |
| M10.share                  | pydepth.Units                         | Dead helper and shadowed name ignored         | Remove live branch (denominators, dead_shadow, held_share)                                       | Higher complexity fraction; depth        |
| M13.dependencies           | pydepth.measure                       | Distinct outgoing production nodes            | Planner adds mix (depth)                                                                         | New target count; depth                  |
| M08/M10                    | pyguard._compare                      | Smaller arrangement                           | Larger mix in same change (no_offsets)                                                           | No cross-slice offset; depth             |
| M08/M10                    | pydepth.Units                         | Equivalent imports (import_initialization)    | Dead or type-only import cannot dilute shares (import_initialization_scope)                      | Count live initialization once; depth    |
| R.file_lines               | pydepth._review                       | Short module                                  | Over 300 lines (review)                                                                          | Actual > limit; review                   |
| R.function_lines           | pydepth._review                       | Short build                                   | Over 40 lines (review)                                                                           | Actual > limit; review                   |
| R.parameters               | pydepth._review                       | Five at configured five                       | Five at default four (review)                                                                    | Actual > limit; review                   |
| R.nesting                  | pydepth._review                       | One condition                                 | Fourth nested condition (review)                                                                 | Actual > limit; review                   |

The separate [vendored review matrix](../templates/review.md) supplies one row per semantic check (R-01 through R-10), with good and bad examples and requested evidence. Record the ID and file:line verdict in review. The tool cannot decide whether an invariant, default, abstraction, type or responsibility belongs at a particular seam.
