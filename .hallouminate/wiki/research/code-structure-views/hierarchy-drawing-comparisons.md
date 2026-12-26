# Hierarchy drawing comparisons: indented list, treemap, icicle, sunburst

In Kobsa’s comparison, no tree visualization beat the indented list of a file explorer. The treemap was the slowest form in one experiment only. Barlow and Neville (2001) timed 15 coworkers on small drawings without text, and the treemap was the slowest of four drawings in four tasks. In Kobsa’s comparison, Treemap 3.2 and Windows Explorer had the shortest task times. A tree with the root at the top was read faster than a radial tree. The results come from the research report on code file structure views ([[sources/research-report-code-file-structure-views]], 2026-12-07).[^report]

## The indented file-explorer list as a baseline

Kobsa (2004) compared five tree visualization systems with Windows Explorer in a between-subjects experiment. He concludes: "While at least one system achieved the same performance as Windows Explorer, none of them showed benefits for users that went significantly beyond this baseline." Tasks about structure and tasks about attributes gave different results for each system. Source: <https://www.ics.uci.edu/~kobsa/papers/2004-InfoVis-kobsa.pdf>.

## Treemap, icicle plot, and sunburst

Barlow and Neville (2001) tested 15 participants on four hierarchy drawings. Performance with the icicle plot "was equivalent to or better than" performance with the node-link organization chart, and the authors explain that the icicle plot "retains the familiar top-to-bottom, left-to-right tree structure". The treemap was the slowest form in four tasks. The authors give a reason: a treemap nests each child inside its parent with an offset, so "the area of a rectangle is not proportional to the size of the node".

Stasko and others (2000) tested 32 participants on file and directory tasks. The sunburst beat the treemap on correctness, mostly on first use, and users preferred it. A later paper calls the quantitative part of this result inconclusive. Sources: <https://courses.ischool.berkeley.edu/i247/s02/readings/barlow.pdf>, <https://www.cc.gatech.edu/~john.stasko/papers/ijhcs00.pdf>.

## Root position in a node-link tree

Burch and others (2011) tracked the eyes of 38 participants who looked for the least common ancestor of marked leaves. "Traditional and orthogonal tree layouts significantly outperform radial tree layouts for the given task", and participants checked their answer more often in the radial layout. Source: <https://joules.de/files/burch_evaluation_2011.pdf>.

## A city drawing of a codebase

Wettel, Lanza, and Robbes (2011) compared a city drawing of a codebase with Eclipse and a spreadsheet, with 41 participants. The city gave "an improvement, in both correctness (+24%) and completion time (-12%)". The paper states the limit: for focused tasks that need a precise answer, the city "did not perform better", and it won on the tasks "that benefit from an overview of the system". Source: <https://wettel.github.io/download/Wettel11a-icse.pdf>.

## Use of the hierarchy results for a Crumb file view

The hierarchy results support an indented list with the root at the top for a view of folders, files, and classes. They show no benefit of a space-filling drawing over the list: in Kobsa’s study, Treemap 3.2 was as fast as Windows Explorer but did not surpass it. The tasks were generic, and no study tested an indented list with names and a text line beside each entry.

Related: [[research/code-structure-views/code-structure-views]].

[^report]: See [[sources/research-report-code-file-structure-views]], evidence rows 11–15 in the original report. The suggestions for Crumb are hypotheses, not measured results for Crumb.

_Source: briesearch run `code-file-structure-comprehension-maps`; primary-source check of 2026-12-20, see [[sources/research-check-cognition-claims]] · Updated: 2026-12-20 · Supersedes: "The treemap was the slowest form in two studies" · 2026-12-20_
