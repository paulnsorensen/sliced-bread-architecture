# sliced-bread-architecture

Reference repository for the Sliced Bread doctrine — a vertical-slice
architecture with organic growth — plus the agent skills, audit tooling, and
docs site that consume it.

## Conventions

- One wiki page per durable, ADR-backed decision — not per session or per
  file touched. Accepted repository-design ADRs live under `decisions/`, one
  page per decision with `[status: ...]` in the title; the top-level index
  links the namespace, not each ADR. Doctrine-revision ADRs are the exception
  (see below).
- [[architecture/doctrine-canonical-source]] governs how the doctrine text
  itself may be edited: the arrows/severity/growth-guards blocks originate
  in `reference/sliced-bread.md`; every consumer copy moves verbatim in the
  same commit, CI-checked for drift.
- Doctrine-revision ADRs (`docs/adr/sliced-bread-doctrine-revision-*.md`)
  live in `docs/adr/`, not in the wiki, and are never mirrored into
  `decisions/`. Wiki pages such as [[architecture/crust-definition]] cite
  them inline and record the _why_. The `decisions/` namespace holds only
  `slice-and-spine-review` design ADRs, which have no `docs/adr` counterpart.
- `research/` holds imported prior-art research reports (briesearch
  output) — cited claim tables, one directory per research slug. Exempt
  from the one-page-per-decision rule; pages there are evidence, not
  decisions.

## Sections

- [[architecture/doctrine-canonical-source]] — why the reference is the sole doctrine authority and how its executable projection prevents consumer drift
- [[architecture/entrypoints-layer]] — why `entrypoints/` exists as a fourth
  layer and why only the composition root may import concrete adapters
- [[architecture/crust-definition]] — what a slice's public seam is,
  including the positional crust for languages with no native visibility
  mechanism
- [[architecture/event-model]] — why cycle-breaking events must live in
  `common/` and how event machinery is staged by how far delivery travels
- [[architecture/growth-signals-advisory]] — why the numeric growth
  thresholds are advisory signals, not gradeable violations
- [[architecture/framework-leaning]] — when a framework's own mechanism
  satisfies a doctrine role directly, instead of being wrapped
- [[architecture/skill-distribution]] — why the `skills/` tree is
  distributed by the dotfiles repo rather than this one, and what that
  means for unmerged skills
- [[architecture/audit-tool-testing]] — how the dependency-free audit workflow
  script is unit-tested despite its top-level `return`, and the traps in its
  redaction, concurrency, and site-build seams
- [[architecture/sliced-bread-guard]] — why the deterministic CI guard compares
  identity sets against a shrink-only baseline, and where its trust boundary ends
- [[architecture/depth-ratchet]] — why per-slice depth numbers ratchet against a
  human-owned baseline, report mode is the default, and gains tighten only
- [[decisions/index]] — accepted ADRs backing this repository's design
  decisions, one page per decision
- [[domain-model]] — cumulative ubiquitous language for the project (Slice,
  Crust, Spine, Seam, Disposition, Link level, Change coupling, Hot path)
- [[research/slice-spine-review-prior-art/slice-spine-review-prior-art]] —
  prior-art survey for the slice-and-spine review aspect: no existing
  tool/OSS/methodology combines human-guided sessions, whole-repo scope,
  per-file+test fan-out, and seam-disposition verdicts; terms of art and
  claim tables in sub-reports
- [[research/architecture-metrics-tooling/architecture-metrics-tooling]] —
  tooling survey for measurable slice checks: which libraries, CLIs, and
  skills compute Martin's package metrics, connascence, reflexion/DSM
  conformance, and fitness functions; plus [[sources/slopcodebench]]
- [[research/crust-presentation-deep-modules/crust-presentation-deep-modules]] —
  how a crust should present a deep module so behavior reads clearly: doctrine
  gap (no presentation form, no single-file crust doc convention, no delivery
  crust term), APOSD interface-cost grounding, three observed Python forms
- [[research/existing-architecture-analysis-tools/existing-architecture-analysis-tools]] —
  existing tools for deterministic slice-and-spine calculations
