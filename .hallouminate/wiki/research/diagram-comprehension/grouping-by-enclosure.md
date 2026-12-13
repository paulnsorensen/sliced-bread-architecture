# Grouping by enclosure in diagrams

A shared enclosing region can outweigh proximity as a grouping cue. Regions can nest. But a group overlay drawn over an existing node-link layout cost about 25 percent accuracy on network tasks in one large study. The results come from the research report on human graphical comprehension ([[sources/research-report-human-graphical-comprehension]], 2026-12-07).[^report]

## Common region as a grouping cue

Palmer (1992) shows with demonstrations that elements inside one region are seen as one group. The cue "is capable of overcoming the effects of other powerful grouping factors such as proximity and similarity". The smallest enclosing area wins, and the cue "can follow a hierarchical embedding scheme", so a region inside a region reads as a sub-group. The paper gives demonstrations and no numeric ranking of grouping cues. Source: <https://e-edu.nbu.bg/pluginfile.php/951829/mod_resource/content/1/Stephen-Palmer%20-%20Common%20region%20-%20A%20new%20principle%20of%20perceptual%20grouping%201992.pdf>.

## The cost of a group overlay on a node-link diagram

Jianu and others (2014) tested four ways to show groups on a node-link diagram with about 800 subjects and ten task types. They report that "visually encoding group information over basic node-link diagrams incurs an accuracy penalty of about 25% in solving network tasks". A contour around the members was best for questions about group membership, and prominent group labels improved memory. The study used generic networks, and only the abstract and introduction were read. Source: <https://yifanhu.net/PUB/paper_TVCG2014_groupinfo.pdf>.

## How the two grouping results fit together

The two grouping results do not conflict. Palmer shows that a region groups its members. Jianu shows that a region drawn over a layout that was not made for it makes edges harder to follow. The overlay study did not test nested boxes that the layout respects, with members placed inside and edges routed around.

## Use of the grouping results for Crumb layers and groups

Crumb draws a layer as a region and a group as one box with a member count. The grouping results support a region for a layer, a title on each region, and a layout that keeps edges out of regions that they do not enter. The memory studies on [[research/diagram-comprehension/diagram-size-limits]] do not set a limit on group size.

Related: [[research/diagram-comprehension/diagram-comprehension]].

[^report]: See [[sources/research-report-human-graphical-comprehension]], evidence rows 9, 20 in the original report. The suggestions for Crumb are hypotheses, not measured results for Crumb.

_Source: briesearch run `human-diagram-comprehension-perception-studies` · Updated: 2026-12-12_
