# Code maps and signature skeletons in practice

Documented practice for a code map agrees on one shape: a file tree, the important names in each file, and no bodies. The advice for a human reader adds reasons, invariants, and boundaries, and says to keep the map short. The report found a measured benefit of a signature skeleton only for AI agents. The results come from the research report on code file structure views ([[sources/research-report-code-file-structure-views]], 2026-12-07).[^report]

## Code map advice for a human reader

The ARCHITECTURE.md advice (matklad, 2021) says that a code map must answer "where's the thing that does X?" and "what does the thing that I am looking at do?". "A codemap is a map of a country, not an atlas of maps of its states." The post says to name important files, modules, and types, not to link them because links go stale, to call out architectural invariants, and to point out boundaries between layers. It says to keep only facts that change slowly. The statement in the post that it takes "10x more time to figure out where you should change the code" is the author's experience, not a measurement.

The C4 model calls its code level "very much an optional level of detail". It says to generate the diagram with tooling and to show "only those attributes and methods that allow you to tell the story that you want to tell".

## What a developer cannot read from the code

LaToza, Venolia, and DeLine (2006) surveyed developers at Microsoft. 66 percent agreed that "understanding the rationale behind a piece of code" was a serious problem. 82 percent agreed that it takes a lot of effort to understand "why the code is implemented the way it is", and 62 percent said the same for "what it's trying to accomplish". Dagenais and others (2010) interviewed 18 newcomers to projects. Documents worked as a map, but they often lacked design, examples, and reasons.

## Repository maps and signature skeletons for AI agents

Aider's repository map lists each file, then its key classes and functions with their signature lines. Aider ranks files with "a graph ranking algorithm, computed on a graph where each source file is a node and edges connect files which have dependencies", and cuts the map to a token budget. The map "only includes the most important identifiers, the ones which are most often referenced by other portions of the code".

The Agentless tool (Xia 2024) first shows a plain file tree, then a skeleton of each chosen file: class and function headers, class fields, and comments. In its ablation on 300 issues, the skeleton found the correct element in 58.33 percent of issues against 53.67 percent for the complete file, at 0.02 dollars against 0.15. RepoGraph (Ouyang 2024) gives one case where added context lowered the score. In its main test on SWE-bench-Lite, the graph raised the resolve rate of all four tools. The paper then tested four ways to add an extract of the graph to the prompts of Agentless. Agentless alone resolved 27.33 percent of the issues. A flattened 2-hop extract, 10,505 tokens on average, gave 26.00 percent, "even lower than the original baseline". The other three extracts were smaller, 718 to 2,311 tokens on average, and gave 28.33 to 29.67 percent. The paper says that a summary of the extract "alleviates context length constraints and enhances information organization". Its test does not separate the two causes, and the smallest extract did not score highest.

## Filters and folds for a tree

Kersten and Murphy (2006) filtered the Eclipse package tree to the elements of the current task, in a field study with 16 programmers. The share of edits to navigation rose, and the result is statistically significant. The study has no control group, and the filter uses each programmer's own history, which a static view does not have. Heer and Card (2004) describe a tree that replaces its lowest-interest nodes with one aggregate entry that expands on a click.

## Use of the code map results for a Crumb file view

The code map results support these contents for a file view: the folder tree, each file with a purpose line, the names that other code uses, and a fold for the rest. They also support a statement of invariants and boundaries beside the tree, which Crumb holds in its rules and layers. Symbol detail in a kept document goes stale, so the tool must check each named file and class against the code.

Sources: <https://matklad.github.io/2021/02/06/ARCHITECTURE.md.html>, <https://c4model.com/diagrams/code>, <https://aider.chat/2023/10/22/repomap.html>, <https://arxiv.org/pdf/2407.01489>, <https://arxiv.org/pdf/2410.14684>, <https://plg.uwaterloo.ca/~migod/846/papers/murphy-fse06.pdf>, <https://www.microsoft.com/en-us/research/wp-content/uploads/2016/02/p492-latoza.pdf>.

Related: [[research/code-structure-views/code-structure-views]].

[^report]: See [[sources/research-report-code-file-structure-views]], evidence rows 17–28 in the original report. The suggestions for Crumb are hypotheses, not measured results for Crumb.

_Source: briesearch run `code-file-structure-comprehension-maps`; primary-source check of 2026-12-20, see [[sources/research-check-cognition-claims]] · Updated: 2026-12-20 · Supersedes: "RepoGraph (Ouyang 2024) shows the opposite risk" · 2026-12-20_
