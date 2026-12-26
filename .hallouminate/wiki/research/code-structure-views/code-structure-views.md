# Code structure views: how to show files and classes for comprehension

To help a reader find code, try an indented file list with key class and function names, one line of purpose for each file, and a count of folded entries. The report found no evidence that a treemap, sunburst, or circle packing works better for this task. This page is the synthesis of the research report on code file structure views ([[sources/research-report-code-file-structure-views]], 2026-12-07).[^report] The confidence is `speculating`: no study tests an annotated file tree with human readers.

## Why a file view is worth its space

Developers spend about 58 percent of their time on program comprehension (Xia 2018, field study, 78 professionals, 3,148 hours). In a lab study, the mechanics of navigation took 35 percent of task time (Ko 2006). The two numbers measure different things and must not be added. Both say that the search for the right place is a large cost, and a file view is an aid for that search.

## The form of a code structure view that the evidence supports

Four results from the report on code file structure views decide the form of the view:

1. **Indented list.** No tree visualization system gave a benefit significantly beyond the file-explorer list (Kobsa 2004). In that study, Treemap 3.2 was as fast as the list, with no significant difference. A treemap without text was the slowest of four drawings in one experiment with 15 people (Barlow and Neville 2001). See [[research/code-structure-views/hierarchy-drawing-comparisons]].
2. **Names first.** When developers browsed the package tree, a common path was to read the file name, then the names inside the file, then open the file. Most task starts (40 of 48) began with a text search instead. See [[research/code-structure-views/names-as-navigation-cues]].
3. **A purpose beside the name.** In one debugging study of 10 developers, names often misled them, and those names were mostly method names. The reason behind code is what developers find hardest to get. See [[research/code-structure-views/names-as-navigation-cues]] and [[research/code-structure-views/code-maps-and-signature-skeletons]].
4. **Fewer entries.** In a field study of 16 programmers, a task-filtered Eclipse tree (Mylar) went with a higher share of edits among navigations (Kersten and Murphy 2006). The study had no control group and did not isolate the filter. In one benchmark, a large extract of a code graph lowered the score of one AI coding tool. The extract was about 10,505 tokens and went into the prompt without a summary. Three smaller extracts of the graph raised the score. The source does not show that more structure lowers the score. See [[research/code-structure-views/code-maps-and-signature-skeletons]].

## What a code structure view must not try to do

A spatial overview helps overview questions only. The city drawing of a codebase (Wettel 2011) raised correctness by 24 percent against an IDE with a spreadsheet, but it did not win on precise questions, and one task defeated it: 19 of 22 participants scored zero. A file view therefore answers "where is the thing that does X?" and "what does this file do?". It does not answer "what does this call return?"; that question belongs to a table of operations.

## Contradictions in the code structure evidence

- The indented list was not beaten (Kobsa 2004), but a city drawing beat an IDE with a spreadsheet (Wettel 2011). The baselines differ, and the city won on overview questions only.
- Human-facing advice (ARCHITECTURE.md, the C4 model) keeps symbol detail out of a kept document. Maps for AI agents (Aider, Agentless) put signatures in. The first group writes a document that a person keeps; the second generates the map each time.
- Names are the main cue and names often mislead. Both hold in the same small studies. The measured rate is for navigation to methods (Piorkowski 2016), not for file names.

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

## Crumb graph language: a reader test for call order

The proposed Crumb graph language connects a steel thread, domain terms and a slice’s crust through the same public operation. Test whether a reader can spot a broken failure path when call order changes but the public operations and callers do not.

Give the reader this checkout example. Ask what can go wrong if the card is declined. Then ask them to fix the order without changing a contract.

```text
model Checkout base patch

slice Orders "Keeps the order and coordinates checkout."
slice Stock "Reserves stock and releases holds."
slice Billing "Collects payment and issues receipts."

term Orders.Order "A customer's request to buy the items."
term Stock.Hold "A reservation, created only when reserve succeeds."
term Billing.Receipt "Evidence of an accepted charge."

offer Stock.reserve(Orders.Order) -> Stock.Hold
offer Stock.release(Stock.Hold)
offer Stock.inspect(Stock.Hold)
offer Billing.charge(Orders.Order) -> Billing.Receipt

call hold Orders -> Stock.reserve
call pay Orders -> Billing.charge
call undo Orders -> Stock.release

case decline "Card declined"
  given Orders.Order
  fail pay -> undo
  before hold pay
  after pay hold

case paid "Payment accepted"
  given Orders.Order
  before hold pay
  after pay hold
```

- **Crusts.** A box names the owner. An `offer` names an operation on its public interface. A `call` names a crossing from one owner to that operation. Ask why `Stock.inspect` is public but has no caller in this model.
- **Domain terms.** Follow `Stock.Hold` from the result of `reserve` to the input of `release`. The owner is part of the name. An unrelated `Billing.Hold` would not meet that requirement.
- **Steel thread.** Read the numbered calls in order. A failed call produces no result. Skip the rest of the normal path and follow the recovery arrow. Before the change, `hold` supplied the reservation. After the change, `pay` fails first. The recovery `undo` needs a reservation that does not exist.
- **Change review.** Switch between the two orders with `Stock.release` selected. Check that the same operation stays selected and that changing the last line of `decline` to `after hold pay` restores the missing input. Repeat with payment accepted. The order still changed, but the recovery is not on that path.

For the retry case, ask the reader to distinguish returning a decision (`reply`), writing a new state (`set`), explicitly keeping state without a write (`keep`) and missing evidence about the earlier path (`before ?`). Do not infer a write from a return or unchanged state from silence.

### What a Crumb graph node must show without selection

For a call in a Crumb steel thread, can the reader identify the input supplier and the outcome from the node alone? Hide the inspector. Ask the reader to explain each node before opening its source to check the answer.

- **Owner and crust.** What is this slice responsible for? Which operation does it offer, who declares a call to it, and what goes in and out? Distinguish an operation with no declared caller from a call that this case skips.
- **Steel thread.** Which call supplied this input? In the declined checkout, point to the failed charge, the skipped reservation and the blocked recovery. The recovery follows the failure, not the skipped call. Change the order and identify the supplier again.
- **Domain term.** What does the term mean, who owns it, and which operations produce or require it? A declared result is not evidence that this case produced it.

Repeat with a retry that calls the same start operation twice. Ask which call supplies the attempt that completes. The operation name alone cannot answer that question. Show the call ID next to its inputs, reply and state changes. A source location can support the rule without proving it ran.

This is a design hypothesis. The model checks which terms are available, not which object a call used. A declared call is not proof of a call site, and a call site is not a runtime observation. Record whether the reader can explain the failure and point to the evidence for each claim.

[^report]: See [[sources/research-report-code-file-structure-views]], evidence rows 1–32 in the original report. The suggestions for Crumb are hypotheses, not measured results for Crumb.

_Source: briesearch run `code-file-structure-comprehension-maps` and Crumb prototype reader tests, including the checkout and node detail exercises; primary-source check of 2026-12-20, see [[sources/research-check-cognition-claims]] · Updated: 2026-12-20 · Supersedes: "treemaps were the slowest form", "Names mislead often", "more structure reduced the score of an AI agent" · 2026-12-20_
