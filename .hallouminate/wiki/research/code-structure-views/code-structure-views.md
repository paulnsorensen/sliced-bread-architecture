# Code structure views: how to show files and classes for comprehension

To help a reader find code, try an indented file list with key class and function names, one line of purpose for each file, and a count of folded entries. The report found no evidence that a treemap, sunburst, or circle packing works better for this task. This page is the synthesis of the research report on code file structure views ([[sources/research-report-code-file-structure-views]], 2026-12-07).[^report] The confidence is `speculating`: no study tests an annotated file tree with human readers.

## Why a file view is worth its space

Developers spend about 58 percent of their time on program comprehension (Xia 2018, field study, 78 professionals, 3,148 hours). In a lab study, the mechanics of navigation took 35 percent of task time (Ko 2006). The two numbers measure different things and must not be added. Both say that the search for the right place is a large cost, and a file view is an aid for that search.

## The form of a code structure view that the evidence supports

Four results from the report on code file structure views decide the form of the view:

1. **Indented list.** No tree visualization system gave a benefit significantly beyond the file-explorer list, and treemaps were the slowest form. See [[research/code-structure-views/hierarchy-drawing-comparisons]].
2. **Names first.** A developer reads the file name, then the names inside the file, then opens the file. See [[research/code-structure-views/names-as-navigation-cues]].
3. **A purpose beside the name.** Names mislead often, and the reason behind code is what developers find hardest to get. See [[research/code-structure-views/names-as-navigation-cues]] and [[research/code-structure-views/code-maps-and-signature-skeletons]].
4. **Fewer entries.** A tree filtered to the relevant elements raised productivity in a field study, and more structure reduced the score of an AI agent in one benchmark. See [[research/code-structure-views/code-maps-and-signature-skeletons]].

## What a code structure view must not try to do

A spatial overview helps overview questions only. The city drawing of a codebase (Wettel 2011) raised correctness by 24 percent against an IDE with a spreadsheet, but it did not win on precise questions, and one task defeated it: 19 of 22 participants scored zero. A file view therefore answers "where is the thing that does X?" and "what does this file do?". It does not answer "what does this call return?"; that question belongs to a table of operations.

## Contradictions in the code structure evidence

- The indented list was not beaten (Kobsa 2004), but a city drawing beat an IDE with a spreadsheet (Wettel 2011). The baselines differ, and the city won on overview questions only.
- Human-facing advice (ARCHITECTURE.md, the C4 model) keeps symbol detail out of a kept document. Maps for AI agents (Aider, Agentless) put signatures in. The first group writes a document that a person keeps; the second generates the map each time.
- Names are the main cue and names often mislead. Both hold.

## Open choices for a Crumb file view

The report on code file structure views leaves four choices open for the owner:

- Which names of a file the view shows: the exported names, the most-referenced names, or all top-level definitions.
- Who writes the one-line purpose: a person, or the tool from the module docstring.
- The fold rule for tests and small helper files.
- Whether the view is a separate board or part of the focus card.

## Local checks for a Crumb file view

The smallest check is a reader test. Give one reader who has not read the module five "where is X" questions with the file view, and record correct answers and time. Repeat with the purpose lines removed.

A second Crumb file view test asks a reader to follow one case through three views and return to the same source line. Start with a failed attempt that leaves a task pending. Keep the case and revision fixed.

1. **Steel thread.** Follow the calls from the command to the write. Which slice decides whether the task can run again? Ask which calls the source shows and which, if any, were observed at runtime.
2. **Domain language.** Explain how the attempt can fail while the task stays pending. Point to the two records that support the answer.
3. **Crusts.** Find the owning slice’s [[architecture/crust-definition|public interface]]. Identify the request the caller uses, a different exported name and a private helper. Which call site proves that the caller uses the request?

Return to the original line. Record whether the reader kept the same case, found the line without searching again and distinguished an export from a call. The prototype can check that the selection survives. Only a reader test can check understanding.

[^report]: See [[sources/research-report-code-file-structure-views]], evidence rows 1–32 in the original report. The suggestions for Crumb are hypotheses, not measured results for Crumb.

_Source: briesearch run `code-file-structure-comprehension-maps` and Crumb prototype reader test proposal · Updated: 2026-12-12_
