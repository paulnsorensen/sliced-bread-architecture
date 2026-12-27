# Skill distribution

How the `skills/` tree reaches coding harnesses on developer machines.

- Distribution is owned by the dotfiles repo, not this one: the
  `paulnsorensen/sliced-bread-architecture` entry in dotfiles
  `skills/_registry.yaml` propagates every `skills/<name>/SKILL.md` dir via
  two legs on `dots sync` — chezmoi vendoring (claude + omp) and npx
  `skills add` (the harnesses in `SKILL_HARNESSES`, e.g. codex, cursor).
- Vendoring is unpinned and floats to `main` — a skill on an unmerged branch
  is invisible to every harness until its PR merges.
- Both legs copy only the `skills/<name>/` folders, one at a time, so
  `reference/` never reaches a machine. The review skill therefore ships the
  full guide as `skills/sliced-bread-review/references/sliced-bread.md`, which
  the npx leg installs to
  `~/.agents/skills/sliced-bread-review/references/sliced-bread.md`. That
  installed path is a contract with dotfiles, whose global agent instructions
  are to point at it ([dotfiles#1982](https://github.com/paulnsorensen/dotfiles/pull/1982)).
  Do not move or rename the file without changing dotfiles too.
- The shipped guide must be a regular file, not a symlink to `reference/`.
  With a symlink, `skills add --copy` (1.12.2) reports success but drops the
  file, and `cp -r` leaves a dangling link.
  `scripts/check-contracts.mjs` fails when the copy is missing or differs from
  the reference; see [[architecture/doctrine-canonical-source]].
- `sliced-bread-audit` has no `SKILL.md` (it is a Workflow script), so
  registry auto-discovery skips it; it installs manually per its README.
  Dotfiles ships a same-named but separately-authored audit workflow
  (`dot_claude/exact_workflows/sliced-bread-audit.js`); treat the two as
  distinct — reconcile deliberately rather than copying between them.
