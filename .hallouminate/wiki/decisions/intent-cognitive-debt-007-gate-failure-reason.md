# ADR intent-cognitive-debt-007: A gate failure prints the reason [status: accepted]

- **Context:** A guard failure prints `SB-0N <title>: <from> -> <to>` and a count line (`skills/sliced-bread-guard/scripts/sbguard_lib/gate.py:54-56`, `skills/sliced-bread-guard/SKILL.md:110`). It prints no reason and no doctrine link. The owner's words on 2026-11-30 were "A for now", so this decision is provisional.
- **Decision:** Each failing rule prints one sentence of reason and a doctrine link, once for the rule.
- **Alternatives:** (a) A pointer only: the output line stays, and a command such as `explain SB-02` gives the reason on request — the agent recommended this, because the owner can then state the reason first and check it. (b) The reason stays in the reference.
- **Consequences:** The documented output line changes, and each consumer checker implements it. The link must not target the installed doctrine copy until [[decisions/intent-cognitive-debt-009-vendored-reference]] is done. Issue #109 reviews this decision after the first 5 gate failures.
