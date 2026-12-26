# Visual comparison of two versions of a diagram

In a visual diff, keeping unchanged nodes in the same place can help a reader stay oriented. To show what changed between two versions of a diagram, put them side by side, overlay them, or draw the difference directly. Each has a known cost, and no retrieved study ranks them for architecture diagrams. The results come from the research report on human graphical comprehension ([[sources/research-report-human-graphical-comprehension]], 2026-12-07).[^report]

## Three designs for a visual comparison

Gleicher and others (2011) survey comparison designs and reduce them to three building blocks. Their summary of the trade-offs:

- **Side by side (juxtaposition).** "Simple to create", but it places "too much of the comparative burden on a viewer's memory".
- **Overlay (superposition).** The reader uses "their perceptual system rather than memory", but the design has "issues with clutter and scalability".
- **Explicit encoding.** The drawing shows the difference itself and takes the work off the reader, but it needs the relation between the objects to be known and it loses context.

The authors add that hybrid designs manage the trade-offs best and bring more complexity. The paper is a taxonomy and gives no measured ranking. Source: <https://graphics.cs.wisc.edu/Papers/2011/GAWJHR11/paper.pdf>.

## Should nodes stay in the same place during a visual diff?

Stable node positions helped readers with specific orientation tasks. Archambault and Purchase (2013) tested orientation tasks in a graph that changes over time. They found that "preserving the mental map for the tasks tested is significantly faster and produces fewer errors". Preserving the mental map means that a node keeps its position from one version to the next. Earlier studies that the paper cites found no gain, so the benefit depends on the task. Only the abstract and introduction were read. Source: <https://link.springer.com/content/pdf/10.1007/978-3-642-36763-2_42.pdf>.

## Use of the comparison results for a Crumb pull-request view

If a pull-request view can match the same task across versions, it can draw the difference directly. Keep the task in one place and label both paths. Compare this with separate views: does the reader have to remember one path while finding the other? See [[research/diagram-comprehension/diagram-size-limits]].

The report proposes showing one real diff in both forms and recording missed changes. For example, in Milknado pull request [#532](https://github.com/paulnsorensen/milknado/pull/532) (base 46177fd9, head e5d0c007), ask why a first failure with three attempts allowed returns a task to `pending` while an unconfirmed start leaves it `running`. Ask the reader to locate the deciding line using the file and symbol cues in [[research/code-structure-views/code-structure-views]]. Record errors and time separately.

Related: [[research/diagram-comprehension/diagram-comprehension]].

[^report]: See [[sources/research-report-human-graphical-comprehension]], evidence rows 21–23 in the original report. The suggestions for Crumb are hypotheses, not measured results for Crumb.

_Source: briesearch run `human-diagram-comprehension-perception-studies` · Updated: 2026-12-12_
