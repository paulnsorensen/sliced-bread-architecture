# Edge routing and path reading in node-link diagrams

When a reader follows a path through a node-link diagram, each edge crossing on the path costs about 0.65 seconds and each 100 degrees of bend costs about 1.7 seconds. Crossings away from the path had no significant cost in the same study. The numbers come from the research report on human graphical comprehension ([[sources/research-report-human-graphical-comprehension]], 2026-12-07).[^report]

## The measured cost of an edge crossing and of a bend

Ware, Purchase, Colpoys, and McGill (2002) measured 43 students on 137 drawings. The time to find a shortest path depended on the path length, on the continuity of the path, on crossings on the path, and on branches off the path. The authors state that "the cognitive cost of a single crossing is approximately the same as 38 degrees of continuity", and that "it may be worth allowing for an occasional crossing in a graph layout if it reduces the bendiness of paths". Each branch off the path added about 0.3 seconds.

Limits of the path cost result: spring layouts only, and paths of 3 to 5 edges. Source: <https://vislab-ccom.unh.edu/pdfs/GraphAesthetics.pdf>.

## Edge crossings in the whole drawing: two studies disagree

Purchase (1997) compared five layout properties in an online experiment. "Reducing the number of edge crosses is by far the most important aesthetic, while minimising the number of bends and maximising symmetry have a lesser effect." A grid layout and wide angles between edges had no significant effect. Ware (2002) found that the total count of crossings "is not a significant indicator of response time", and that only crossings on the path matter. Both studies are small. They agree that a crossing on a path that the reader follows costs time. Source for Purchase: <https://link.springer.com/chapter/10.1007/3-540-63938-1_67>.

## Arrowheads and other marks for edge direction

Two studies by Holten and others measured marks for edge direction. Neither study used a diagram with a few labelled arrows.

Holten and van Wijk (2009) first tested six single-cue representations, and the standard arrow was one of them. Thirty people took part in that experiment: twenty students and ten scientific staff. They answered whether a one-step or a two-step directed connection existed between two nodes of a random graph. The authors conclude that "a standard arrow representation should be avoided whenever possible". They say that its low performance is "probably due to" arrowheads that cause occlusion and clutter. A tapered edge, wide at the start and narrow at the end, performed best. Combinations of taper, intensity, and curvature gave a small gain or no gain over the best single cue. No combination included an arrowhead. Only excerpts of the 2009 paper were read.

Holten and others (2011) tested 25 participants on five representations: tapered, animated, compressed animated, glyph, and compressed glyph. The 2011 study had no arrowhead condition. Its sentence that arrowheads "are a poor choice for depicting directionality in all but very simple graphs" is a summary of the 2009 study. The task was "Is it possible to go from the green node to the orange node in exactly one step?" on random graphs of 70, 140, and 280 nodes. The tapered edge was the fastest overall and the best on the sparse graphs. On the dense graphs, participants were significantly more correct with the compressed animated edge than with the tapered edge.

These results apply to dense drawings more than to a diagram with a few labelled arrows. They do not show that an arrowhead is a poor choice on a small diagram; the 2011 summary itself excepts "very simple graphs". Sources: <https://dl.acm.org/doi/pdf/10.1145/1518701.1519054>, <https://petra.isenberg.cc/publications/papers/Holten_2011_AEP.pdf>.

## Use of the path results for Crumb edges

The path results give one rule and one hypothesis to test on Crumb boards. The rule: keep the paths that the board's questions need free of crossings and sharp bends, and accept a crossing elsewhere. The hypothesis: a second direction cue on an edge gives little or no gain. The only evidence is the 2009 test that stacked taper, intensity, and curvature. That test did not combine an arrowhead with a label or a colour, so it is not a rule against such a pair. No retrieved study covers the direction of flow or the place of a label on an edge.

Related: [[research/diagram-comprehension/diagram-comprehension]].

[^report]: See [[sources/research-report-human-graphical-comprehension]], evidence rows 15–19 in the original report. The suggestions for Crumb are hypotheses, not measured results for Crumb.

_Source: briesearch run `human-diagram-comprehension-perception-studies`; primary-source check of 2026-12-20, see [[sources/research-check-cognition-claims]] · Updated: 2026-12-20 · Supersedes: the arrowhead statement as a result of the 2011 study, and the rule "do not add a second direction mark to an edge" · 2026-12-20_
