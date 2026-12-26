# When a diagram helps a reader: evidence on diagram comprehension

A diagram does not beat text by default. A diagram helps when it puts the facts that the reader needs in one place, and when the reader has the skill to read the notation. This page is the synthesis of the research report on human graphical comprehension ([[sources/research-report-human-graphical-comprehension]], 2026-12-07).[^report] The confidence of the whole set is `speculating`: one study for each result, small samples, and no study on module diagrams.

## Why a diagram can beat text: grouping by location

Larkin and Simon (1987) explain the benefit of a diagram with a model. A diagram indexes information by location, so the reader finds the next fact with "very little search". The same paper states the limit: for a reader who lacks the rules to read it, a diagram is "largely useless". The paper is a model-based argument and gives no effect size.

## Diagram versus text: cognitive fit decides

Petre (1995) measured programs shown as graphics and as text. Graphics were slower than text for every subject, in every condition. Petre concludes that the reading of graphics is a learned skill, and that a bad graphic misleads more than text. Vessey's cognitive fit theory (1991, abstract read) gives the rule: a graph suits a spatial question, a table suits a symbolic question, and a full fit gives "both quicker and more accurate problem solving".

The consequence for a diagram language: a board has no correct form without the list of questions that it must answer. A question about a path or a neighbourhood fits a drawing. A question about an exact value, such as "what does this call return when the row is missing?", fits a table.

## Measured results that apply to a boxes-and-arrows diagram

Six results from the report on human graphical comprehension bear on a boxes-and-arrows diagram. Item 5 is a heuristic from studies of learning, not a result measured on diagrams:

1. **Size.** In one study of UML diagrams, the mean score fell as the element count grew (r = -0.423). Its fit gives about 6.4 to 6.9 of 10 questions correct for 20 to 60 elements. No size number is a tested limit. See [[research/diagram-comprehension/diagram-size-limits]].
2. **Paths.** Each crossing on a path costs about 0.65 seconds and each 100 degrees of bend costs about 1.7 seconds. See [[research/diagram-comprehension/edge-routing-and-path-reading]].
3. **Grouping.** Enclosure can outweigh proximity, but overlays can reduce accuracy on path tasks. See [[research/diagram-comprehension/grouping-by-enclosure]].
4. **Comparison.** Two drawings side by side load the reader's memory; an explicit mark for the difference moves the work off the reader. See [[research/diagram-comprehension/visual-comparison-of-versions]].
5. **Text near the mark (a heuristic, not a result measured on diagrams).** Mayer and Fiorella (2014, abstract read) report median effect sizes for how deeply people learn from a multimedia message, which is a message in words and pictures: words near the matching picture part, 1.10 (22 of 22 experimental tests); removal of extra material, 0.86 (23 of 23); cues that show the organization, 0.41 (24 of 28). The abstract does not name the learners, the materials, or the tests. It mentions no boxes-and-arrows diagram and no skilled reader. Use the three principles as design heuristics for labels and marks. Do not use the numbers as the size of an effect on a diagram reader.
6. **Layout and experience.** Störrle (2011) gave 77 students paper questionnaires with ten questions for each UML diagram. The mean count of correct answers was 6.35 of 10 with a bad layout and 6.76 with a good layout. That gain is about 0.4 questions, or about 7 percent in relative terms. MSc students scored about 14 percent higher than first-year BSc students (6.76 against 5.94 with a bad layout). The paper says that "the effect of experience appears to be twice as big as the effect of layout quality". It also says that its advanced students "did actually not satisfy the definition of an expert".

## Visual encoding: position first, one unique feature for pop-out

Heer and Bostock (2010) repeated the classic encoding experiments with crowd workers. Position was read most accurately. Area was worse than angle, and both were worse than position. A survey page by Healey states that a target with one unique feature, such as a hue or a form, pops out, and that a target defined by a combination of features normally does not. The second statement comes from a partial page extract.

## Notation design: hidden dependencies and secondary notation

Green and Petre (1996) name two properties that matter for a diagram language. A notation has a "hidden dependency" when it shows one direction of a relation and hides the other, such as callees without callers. "Secondary notation" is layout that carries meaning outside the formal rules; experts use it heavily. The Physics of Notations (Moody 2009) was read only through slides and a later draft: about 6 categories for each visual variable, text paired with graphics, and a split of a large diagram into modules and levels.

## Contradictions in the diagram comprehension evidence

- Purchase (1997) found the total count of crossings most important. Ware (2002) found that only crossings on the path matter.
- Petre measured text as faster. Jolak (2020, 240 students) measured better recall of design details with a graphic.
- Störrle found an effect of a compound layout on correct answers (6.76 against 6.35 of 10) and called it notable. Earlier studies of one layout criterion at a time found very small effects.

## Gaps in the diagram comprehension evidence

No retrieved study covers flow direction (top to bottom or left to right), label placement on edges, or a state diagram against a state table.

[^report]: See [[sources/research-report-human-graphical-comprehension]], evidence rows 1–28 in the original report. The suggestions for Crumb are hypotheses, not measured results for Crumb.

_Source: briesearch run `human-diagram-comprehension-perception-studies`; primary-source check of 2026-12-20, see [[sources/research-check-cognition-claims]] · Updated: 2026-12-20 · Supersedes: "only half the questions answered correctly", the effect sizes of Mayer and Fiorella as results for a diagram, "about 14 percent with more skill" · 2026-12-20_
