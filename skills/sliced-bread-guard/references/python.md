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

- List every public module or package seam in `crust`, including nested seams. No underscore-prefixed path components except `__init__.py`. A spine exposes no public imports.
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

`python-1` counts production AST statements, excluding imports, pass, constant expressions, definition headers and simple module data declarations. Lambdas count as logic. Complexity counts function/lambda entries, branches, loops, handlers, Boolean continuations, comprehension generators and filters, and non-default match cases. Both shares use all crust code plus statically reachable implementation units in the slice. Roots include seams, their definitions and spine code. Direct calls, imports, named references and simple constructor or self method references link units. An isolated function or mutually recursive dead cluster cannot dilute the denominator.

This is static evidence, not runtime reachability. Conditional execution, closures, indirect dispatch, arbitrary aliases, string annotations, decorators, generated bindings and data flow through containers can over- or under-count. M12 counts syntactic external production references and explicit re-exports, not bare unused imports or tests. Keep typing, dead-code, coverage, installed-package and acceptance gates. Check live consumers before removing an export. Import analysis includes type-only and function-local imports, package attributes, normal aliases and direct module assignments. Direct dynamic imports, star imports and recognized reflection fail closed. Arbitrary reflection, import hooks, implicit parent initialization, plugin loading and dynamic code hidden behind wrappers require review.

## Check matrix

Implementation names refer to [sbguard_lib](../scripts/sbguard_lib). Each fixture starts with the passing [consumer](../fixtures/python-src). The negative column names a mutation and the matching `test_` method in [test_python.py](../tests/test_python.py). Diagnostics contain ID, file, line and detail. Configuration and baseline failures can point at the file rather than a specific AST node. **Gate** means block unless an eligible identity is already approved. **Depth** means report or block on growth. **Review** never blocks mechanically.

| ID                         | Implementation                        | Passing example                               | Rejected or flagged example (test)                                                               | Diagnostic / gate                        |
| -------------------------- | ------------------------------------- | --------------------------------------------- | ------------------------------------------------------------------------------------------------ | ---------------------------------------- |
| SB-04                      | pyproject.inventory                   | Nested change_plans, mix, CLI and host listed | New root, package, file, test or missing owner (inventory, untracked_vendor_file)                | Unmapped, stale or linked path; block    |
| SB-04                      | model.parse, _python                  | One owner per path                            | Same planner owned twice (invalid_ownership)                                                     | Overlap; setup error                     |
| DRIFT                      | pyguard._render                       | Generated from installed inputs               | Change map or CLI without generating (drift)                                                     | Manifest mismatch; block                 |
| SB-09                      | pyproject._reviews                    | Recursive paths cover services                | Old service path or missed nested file (drift)                                                   | Stale or missing applyTo; block          |
| SB-00                      | `pyimports._imports`, `_access`       | Absolute and relative Plan imports            | Missing project name, alias member, bad relative or unknown external (integrity, scopes)         | Unresolved; no baseline                  |
| SB-00                      | pyimports._inspect                    | Static named import                           | Star, import_module alias, `__import__` or getattr (integrity, alias_assignments)                | Star, dynamic or reflection; no baseline |
| SB-01                      | pyimports._edge                       | Nested public change_plans.Plan               | Direct private module import (crust)                                                             | Deep file; gate                          |
| SB-01                      | pyimports._access                     | Public package alias                          | Arrangement._build via package, local alias or assignment (crust, scopes, alias_assignments)     | File and private member; gate            |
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
| SB-10                      | pyguard._check                        | Established services to domain                | Replace domain with mix at same count (edge_swap)                                                | New node pair; gate                      |
| SB-11                      | pyimports._inspect                    | Domain defines Port                           | Adapter defines aliased typing.Protocol (protocol)                                               | Adapter owns Protocol; gate              |
| M09.public_surface         | pydepth.measure                       | One arrangement slot                          | Export extra (depth)                                                                             | Increased slots; depth                   |
| M12.unused_exports         | pyimports._access, pydepth.measure    | Service calls extra                           | Only test calls it, production merely imports (depth)                                            | Unused slots by path and name; depth     |
| M08.crust_logic_statements | pydepth._logic                        | Delegate to build                             | Add branching helper (depth, shrink)                                                             | More seam statements; depth              |
| M08.share                  | pydepth.Units                         | Live planner method (method_reachability)     | Remove implementation logic (denominators)                                                       | Higher logic fraction; depth             |
| M10.crust_complexity       | pydepth._decisions                    | Straight delegate                             | Add conditional to seam (depth)                                                                  | More decisions; depth                    |
| M10.share                  | pydepth.Units                         | Dead helper and shadowed name ignored         | Remove live branch (denominators, dead_shadow, held_share)                                       | Higher complexity fraction; depth        |
| M13.dependencies           | pydepth.measure                       | Distinct outgoing production nodes            | Planner adds mix (depth)                                                                         | New target count; depth                  |
| M08/M10                    | pyguard._compare                      | Smaller arrangement                           | Larger mix in same change (no_offsets)                                                           | No cross-slice offset; depth             |
| R.file_lines               | pydepth._review                       | Short module                                  | Over 300 lines (review)                                                                          | Actual > limit; review                   |
| R.function_lines           | pydepth._review                       | Short build                                   | Over 40 lines (review)                                                                           | Actual > limit; review                   |
| R.parameters               | pydepth._review                       | Five at configured five                       | Five at default four (review)                                                                    | Actual > limit; review                   |
| R.nesting                  | pydepth._review                       | One condition                                 | Fourth nested condition (review)                                                                 | Actual > limit; review                   |

The separate [vendored review matrix](../templates/review.md) supplies one row per semantic check (R-01 through R-10), with good and bad examples and requested evidence. Record the ID and file:line verdict in review. The tool cannot decide whether an invariant, default, abstraction, type or responsibility belongs at a particular seam.
