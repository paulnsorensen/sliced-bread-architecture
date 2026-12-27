# Sliced Bread Architecture

Vertical-slice architecture with organic growth: group code by business
concept, let structure emerge from pressure, and keep every dependency arrow
pointing in a permitted direction.

Docs site: <https://cheeselord.dev/sliced-bread-architecture/>

```text
entrypoints/   →  app/  →  domains/*  →  domains/common/
app/bootstrap  →  adapters/          (composition root only)
adapters/      →  domains/*
```

## What's here

| Path         | Contents                                                       |
| ------------ | -------------------------------------------------------------- |
| `reference/` | The architecture reference — rationale, anti-patterns, rubrics |
| `skills/`    | Distributable agent skills and workflows for review and audit  |
| `site/`      | The documentation website (Astro Starlight)                    |

## The five rules

1. **Import direction** — every arrow points in a permitted direction; only the
   composition root imports concrete adapters, and nothing imports
   `entrypoints/`.
2. **Crust integrity** — external consumers use a slice's public seam in the
   language's native form, never its internals.
3. **Model purity** — domain code imports stdlib, `common/`, and sibling
   public APIs; infrastructure hides behind ports.
4. **Growth justification** — demonstrated pressure justifies new structure;
   two concrete consumers are normal evidence, not a hard requirement.
5. **Event usage** — events resolve reverse dependencies, not general
   messaging.

<!-- doctrine:growth-summary:start -->

Demonstrated pressure, not a numeric count, justifies new directories and abstractions. Two concrete consumers are the normal evidence threshold, not a hard requirement. A cycle-breaking event dispatcher and a one-file positional crust are canonical examples of pressure that can justify structure with one consumer.

<!-- doctrine:growth-summary:end -->

Start with [`reference/sliced-bread.md`](reference/sliced-bread.md).

## Check a consumer repository

[The guard](skills/sliced-bread-guard/SKILL.md) vendors a CLI, a CI job and a staged hook.
Use dependency-cruiser for TypeScript and JavaScript. For Python 3.11+ see
[installation, the example slice map and the check matrix](skills/sliced-bread-guard/references/python.md).
The Python backend includes the per-slice depth ratchet and needs only Python and Git.

## Development

The website lives in `site/`:

```bash
cd site && npm install && npm run dev
```

PRs are gated by Prettier, markdownlint, and the contract and generated-site
behavior test suite; run the complete copy-paste validation sequence in
[`CONTRIBUTING.md`](CONTRIBUTING.md#validate-locally).
