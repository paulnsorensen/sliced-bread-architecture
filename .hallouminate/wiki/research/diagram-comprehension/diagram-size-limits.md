# Diagram size limits: how many elements a reader can handle

More elements can lower UML comprehension. A study estimated only half the answers would be correct for 20 to 60 elements. A separate study of dense node-link diagrams found accuracy below 50 percent on shortest-path tasks at 50 or more nodes in the denser condition. Neither result sets a safe size for a diagram. The numbers come from the research report on human graphical comprehension ([[sources/research-report-human-graphical-comprehension]], 2026-12-07).[^report] Each number rests on one study.

## Element count and understanding of UML diagrams

Störrle (2014) measured 78 participants with over 1200 measurements on UML diagrams of requirements. He found "a strong negative correlation between diagram size and modeler performance". From a linear fit he concludes that "diagrams with approximately 20 to 60 diagram elements should allow average modelers to answer approximately half of the questions". A plain element count predicted performance as well as the other size measures. Skill reduces the size effect, and a poor layout makes it worse.

Limits of the element count result: the participants were students, the diagrams were use case, activity, and class diagrams, and "half the questions correct" is a weak criterion. Source: <https://backend.orbit.dtu.dk/ws/files/120654649/VL_4d_Size.pdf>.

## Node count and density where path tasks fail

Yoghourdjian and others (2020) measured 22 participants on 42 small-world graphs with 25 to 175 nodes. For a shortest-path task, participants were correct in under half of the trials for graphs with 50 or more nodes and a density of 6 edges for each node, and for graphs with more than 100 nodes and a density of 2. Measures of brain activity, pupil size, and heart rate showed that load rises with difficulty and then falls when people give up.

Limits of the node count result: the graphs were random and the task was one path task. They do not set an upper bound for a curated diagram of modules. Source: <https://arxiv.org/pdf/2008.07944>.

## Working memory as a limit on items in one group

Cowan (2001, abstract read) states that short-term memory holds "about four chunks", with a range of three to five, when the reader cannot group items or rehearse them. This does not prescribe a number of boxes or items in a group. Source: <https://pubmed.ncbi.nlm.nih.gov/11515286>.

## Use of the size limits for Crumb boards

Record element counts when comparing Crumb boards, but do not use 20 to 60 as a target. The studies do not say how to count text rows against boxes. The local check that the report names is a reader test: five questions for each board, with correct answers and time recorded.

Related: [[research/diagram-comprehension/diagram-comprehension]].

[^report]: See [[sources/research-report-human-graphical-comprehension]], evidence rows 8, 11–12, 14 in the original report. The suggestions for Crumb are hypotheses, not measured results for Crumb.

_Source: briesearch run `human-diagram-comprehension-perception-studies` · Updated: 2026-12-12_
