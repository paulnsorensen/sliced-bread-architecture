# Names as navigation cues in code

A developer decides which file to open mostly from names, and a name can mislead. In one lab study, 40 of 48 tasks began with a text search for a name. In another study, 10 developers debugged one program, and 63 of their 179 navigations to a method gave less value than they expected. The results come from the research report on code file structure views ([[sources/research-report-code-file-structure-views]], 2026-12-07).[^report]

## How a developer decides which file to open

Ko, Myers, Coblenz, and Aung (2006) watched 10 developers work on a 500-line Java program in Eclipse. They describe a common sequence: "A developer would look at the name of a file in the package explorer in order to judge its relevance." If the name looked relevant, the developer expanded the node and read the names of methods and fields, or opened the file and skimmed it. The authors state that the package explorer "allowed developers to consider file names and identifiers before looking at more detailed information", and that without it developers "would have had to open many more files". Of 48 task starts, 40 began with a text search for an identifier and 8 began in the package explorer.

Sillito, Murphy, and De Volder (2006) list 44 kinds of question that developers ask during a change. One of the first is "Is there an entity named something like this in that unit (project, package or class)?". A developer who knows only a vague name answers it by a scan of the package tree.

## How often names mislead a developer

In the Ko study, half of the developers on one task opened the class `PencilPaint` first. The relevant file was "the generically named `PaintWindow`". In the editor tabs, the file names showed in abbreviated form and many shared the prefix "Paint", so developers could not tell them apart. In the package tree, expanded nodes forced them to scroll. Together these two overheads cost each developer about 5 minutes.

Piorkowski and others (2016) compared what developers expected from a navigation step with what they got. Ten professional developers at Oracle each debugged one bug in jEdit for 20 minutes. The code base was new to them. The study analyzed 179 navigations, and it defined the destination of a navigation as a method in the editor. The expected value and the actual value came from an interview after the session. In 63 of the 179 navigations (about 35 percent), the developer got less value than expected. In 28 more navigations, the developer expected no value and got none. The paper adds the two groups: about 51 percent of navigations "ended in some degree of disappointment", and the abstract gives this as "over 50%". Developers reported a higher cost than expected in 66 of the 179 navigations (36.9 percent). Developers predicted value almost only from the words in names, mostly method names. These shares come from one debugging task and are not a failure rate for file names. The study names three failures of a name as a cue: the name promises what the code does not hold, the name uses a different word from the developer, and the name answers a different question.

## Full words in names

Hofmeister, Siegmund, and Holt (2017) tested 72 professional developers. Identifiers made of full words gave 19 percent faster defect finding than single letters or abbreviations. The study tested identifiers inside code snippets, not file or folder names.

## Use of the naming results for a Crumb file view

The naming results support two rules for a file view. First, show the file names and the names inside each file, because that is the order in which a developer reads. Second, put a short statement of purpose beside each file name, because a name alone can mislead. No retrieved study measured the second rule with human readers. It is an inference from one example of a misleading file name (Ko 2006) and from the Piorkowski results for navigation to methods.

Sources: <https://faculty.washington.edu/ajko/papers/Ko2006SeekRelateCollect.pdf>, <https://www.cs.ubc.ca/~murphy/papers/other/asking-answering-fse06.pdf>, <http://web0.cs.memphis.edu/~sdf/publications/Piorkowski_et_al_FSE_2016.pdf>, <https://www.infosun.fim.uni-passau.de/publications/docs/HoSeHo17.pdf>.

Related: [[research/code-structure-views/code-structure-views]].

[^report]: See [[sources/research-report-code-file-structure-views]], evidence rows 3–10 in the original report. The suggestions for Crumb are hypotheses, not measured results for Crumb.

_Source: briesearch run `code-file-structure-comprehension-maps`; primary-source check of 2026-12-20, see [[sources/research-check-cognition-claims]] · Updated: 2026-12-20 · Supersedes: "over 50 percent of navigation choices gave less value than the developer predicted" as a rate for file names · 2026-12-20_
