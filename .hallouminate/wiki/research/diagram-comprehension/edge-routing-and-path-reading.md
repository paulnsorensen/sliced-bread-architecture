# Edge routing and path reading in node-link diagrams

When a reader follows a path through a node-link diagram, each edge crossing on the path costs about 0.65 seconds and each 100 degrees of bend costs about 1.7 seconds. Crossings away from the path had no significant cost in the same study. The numbers come from the research report on human graphical comprehension ([[sources/research-report-human-graphical-comprehension]], 2026-12-07).[^report]

## The measured cost of an edge crossing and of a bend

Ware, Purchase, Colpoys, and McGill (2002) measured 43 students on 137 drawings. The time to find a shortest path depended on the path length, on the continuity of the path, on crossings on the path, and on branches off the path. The authors state that "the cognitive cost of a single crossing is approximately the same as 38 degrees of continuity", and that "it may be worth allowing for an occasional crossing in a graph layout if it reduces the bendiness of paths". Each branch off the path added about 0.3 seconds.

Limits of the path cost result: spring layouts only, and paths of 3 to 5 edges. Source: <https://vislab-ccom.unh.edu/pdfs/GraphAesthetics.pdf>.

## Edge crossings in the whole drawing: two studies disagree

Purchase (1997) compared five layout properties in an online experiment. "Reducing the number of edge crosses is by far the most important aesthetic, while minimising the number of bends and maximising symmetry have a lesser effect." A grid layout and wide angles between edges had no significant effect. Ware (2002) found that the total count of crossings "is not a significant indicator of response time", and that only crossings on the path matter. Both studies are small. They agree that a crossing on a path that the reader follows costs time. Source for Purchase: <https://link.springer.com/chapter/10.1007/3-540-63938-1_67>.

## Arrowheads and other marks for edge direction

Holten and others (2011) state that their earlier study "showed that arrowheads are a poor choice for depicting directionality in all but very simple graphs", because the heads overlap and clutter. A tapered edge, wide at the source and narrow at the target, was read fastest on sparse graphs in the 2011 study with 25 participants. Several direction cues on one edge gave no gain. These results use random graphs and the task "is there an edge from A to B", so they apply to dense drawings more than to a diagram with a few labelled arrows. Source: <https://petra.isenberg.cc/publications/papers/Holten_2011_AEP.pdf>.

## Use of the path results for Crumb edges

The path results give two rules to test on Crumb boards. First, keep the paths that the board's questions need free of crossings and sharp bends, and accept a crossing elsewhere. Second, do not add a second direction mark to an edge. No retrieved study covers the direction of flow or the place of a label on an edge.

Related: [[research/diagram-comprehension/diagram-comprehension]].

[^report]: See [[sources/research-report-human-graphical-comprehension]], evidence rows 15–19 in the original report. The suggestions for Crumb are hypotheses, not measured results for Crumb.

_Source: briesearch run `human-diagram-comprehension-perception-studies` · Updated: 2026-12-12_
