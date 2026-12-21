# Grouping by enclosure in diagrams

A shared enclosing region can outweigh proximity as a grouping cue. Regions can nest. But a group overlay drawn over an existing node-link layout cost about 25 percent accuracy on one path-tracing task in one online study, with about 60 users for each visualization. The results come from the research report on human graphical comprehension ([[sources/research-report-human-graphical-comprehension]], 2026-12-07).[^report]

## Common region as a grouping cue

Palmer (1992) shows with demonstrations that elements inside one region are seen as one group. The cue "is capable of overcoming the effects of other powerful grouping factors such as proximity and similarity". The smallest enclosing area wins, and the cue "can follow a hierarchical embedding scheme", so a region inside a region reads as a sub-group. The paper gives demonstrations and no numeric ranking of grouping cues. Source: <https://e-edu.nbu.bg/pluginfile.php/951829/mod_resource/content/1/Stephen-Palmer%20-%20Common%20region%20-%20A%20new%20principle%20of%20perceptual%20grouping%201992.pdf>.

## The cost of a group overlay on a node-link diagram

Jianu and others (2014) tested four ways to show groups on a node-link diagram with about 800 subjects and ten task types. The abstract reports that "visually encoding group information over basic node-link diagrams incurs an accuracy penalty of about 25% in solving network tasks". The body ties the 25 percent to one task, path tracing: subjects judged if a sequence of nodes was a valid path. About 60 Mechanical Turk users for each visualization did ten instances of this task. The baseline, a plain node-link diagram with colored node labels, was more accurate than each of the three overlays. In the other two network tasks, degree estimation and neighbor selection, the baseline differed significantly only from one overlay, LineSets. A contour around the members was best for questions about group membership, and prominent group labels improved memory. The study used one book-recommendation network of about 850 books, and the visualizations shared one network layout. The abstract, the methods, the task table, and the results for the network tasks were read. Source: <https://yifanhu.net/PUB/paper_TVCG2014_groupinfo.pdf>.

## How the two grouping results fit together

The two grouping results do not conflict. Palmer shows that a region groups its members. Jianu shows that a group overlay drawn over a layout that all conditions shared lowered accuracy on one path-tracing task. The overlay study did not test nested boxes that the layout respects, with members placed inside and edges routed around.

## Use of the grouping results for Crumb layers and groups

Crumb draws a layer as a region and a group as one box with a member count. The grouping results support a region for a layer, a title on each region, and a layout that keeps edges out of regions that they do not enter. The memory studies on [[research/diagram-comprehension/diagram-size-limits]] do not set a limit on group size.

Related: [[research/diagram-comprehension/diagram-comprehension]].

[^report]: See [[sources/research-report-human-graphical-comprehension]], evidence rows 9, 20 in the original report. The suggestions for Crumb are hypotheses, not measured results for Crumb.

_Source: briesearch run `human-diagram-comprehension-perception-studies`; primary-source check of 2026-12-20, see [[sources/research-check-cognition-claims]] · Updated: 2026-12-20 · Supersedes: "about 25 percent accuracy on network tasks" · 2026-12-20_
