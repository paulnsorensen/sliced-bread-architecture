# Research check: the cognition claims of the wiki against their sources

The Crumb project's check of 2026-12-20 compared 45 research claims of this wiki with their sources. It supports one conclusion: the research gives heuristics for a diagram language, and it does not justify the design of Crumb.
Canonical source: the local research record `crumb-reground` of the repository owner (workflow runs `wf_b55f606f-4c8` and `wf_3e476907-54f`). It has no URL.

## Result of the research check in numbers

Two agents checked 45 claims of the pages under `research/diagram-comprehension` and `research/code-structure-views`, and of two pages of a second wiki. 23 claims are confirmed. 14 say more than the source. 4 apply a result to a task that the source did not test. 1 is wrong. 3 could not be checked. No source that an agent read tests a reviewer who reads a code change with views of this kind.

Three more agents then read the primary source of eight statements again, and wrote the text that the source supports. The eight corrections are on these pages:

- [[research/diagram-comprehension/diagram-size-limits]] — Störrle 2014: the fit gives about 6.4 to 6.9 of 10 answers correct for 20 to 60 elements, not half.
- [[research/diagram-comprehension/grouping-by-enclosure]] — Jianu 2014: the loss of 25 percent is for one path-tracing task.
- [[research/diagram-comprehension/diagram-comprehension]] — Störrle 2011: the gain from layout is about 0.4 of 10 questions. Mayer and Fiorella 2014: the effect sizes are for learning from words and pictures, not for a diagram reader.
- [[research/diagram-comprehension/edge-routing-and-path-reading]] — Holten 2011 had no arrowhead condition. The statement about arrowheads comes from Holten and van Wijk 2009.
- [[research/code-structure-views/hierarchy-drawing-comparisons]] — the treemap was the slowest drawing in one experiment (Barlow and Neville 2001), and among the fastest in Kobsa 2004.
- [[research/code-structure-views/names-as-navigation-cues]] — Piorkowski 2016: 10 developers, one debugging task, navigation to methods.
- [[research/code-structure-views/code-structure-views]] and [[research/code-structure-views/code-maps-and-signature-skeletons]] — RepoGraph: one large extract of a code graph lowered the score of one tool, and three smaller extracts raised it.

## Statements that the research check confirmed

The research check confirmed these statements for the notations, people and tasks of their studies:

- A diagram is not faster than text by default (Petre 1995).
- Understanding the change is the main difficulty of code review (Bacchelli and Bird 2013, one company).
- The reason for a change and the intent of a design are the facts that are hardest to get from code (LaToza 2006, Ko 2007, Tao 2012; reported by developers).
- No tree drawing was better than an indented list (Kobsa 2004). A picture helped overview tasks and did not help exact questions (Wettel 2011).
- 40 of 48 task starts began with a text search for a name (Ko 2006, 10 developers).
- Each line crossing on a path costs about 0.65 seconds (Ware 2002, random layouts, short paths).
- A box around a group is a strong grouping cue (Palmer 1992, simple displays).

## Limits of the research check

The first research check read 20 of the 45 claims against a saved capture only, not against the paper. The second check read the primary source for the eight corrected statements. For Holten and van Wijk 2009 it read excerpts, and for Mayer and Fiorella 2014 it read the abstract. A statement that neither check corrected is not proven by this check. No person has tested a Crumb view. A reader test is still the only way to replace an argued rule with a measured one.

_Source: local research record `crumb-reground`, 2026-12-20 · Updated: 2026-12-20_
