# Follow-up ideas from the intent and cognitive debt decisions

Four ideas came out of the decision session of 2026-11-30 on intent debt and cognitive debt. Nobody committed to them. Two have an issue.

## A checker for each supported language

The slice map schema is one document for all languages, and each consumer owns its checker; see [[decisions/intent-cognitive-debt-001-schema-owner]]. The owner wants a plan for a checker for each supported language. Issue #107 holds the plan questions. Where each checker lives is not decided.

## A role for each node that is not a slice

A node in a slice map has a name, paths, and edges, and it has no role. So no rule compares a map with the doctrine arrows. A role for each node that is not a slice (`app`, `entrypoint`, `adapter`, `common`) lets a rule make that comparison. It can also replace the `[[spine]]` table, which loses its name; see [[decisions/intent-cognitive-debt-004-spine-term-removed]].

## A prediction step for each pull request

The seam walk gets a prediction step first; see [[decisions/intent-cognitive-debt-006-seam-walk-prediction]]. For each pull request, the owner can state the touched slices and crusts before the review output shows them. That step needs a touched-nodes command as the answer key, and the command needs a checker for each language. Issue #108 holds the evidence and the risk.

## The map's own reason on an SB-06 failure

Each map edge gets a reason; see [[decisions/intent-cognitive-debt-003-edge-reason]]. When a `requires` edge is missing (rule SB-06), the gate can print the reason that the map holds for that edge. This depends on an open point: whether a `requires` edge needs a reason.
