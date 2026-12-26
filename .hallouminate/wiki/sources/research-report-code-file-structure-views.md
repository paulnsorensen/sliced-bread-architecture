# Research report: How should a file and class structure be shown so that code is easier to understand?

The Crumb file and class view draws on four research runs on code navigation, trees, and code maps.

The project report, "Research: How should a file and class structure be shown so that code is easier to understand?" (2026-12-07, SHA-256 prefix `abb55c9aec6b6772`), maps each claim to a saved extract and line range. The report and extracts are local research records. The external sources are listed below.

## What the code file structure report covers

The report on code file structure views has 32 claim rows. Each row is marked as a measured study or as documented practice. The overall confidence is `speculating`: the measured studies are small and use file browsers or AI agents, and no study tests an annotated file tree with human readers.

The wiki pages that carry its claims:

- [[research/code-structure-views/code-structure-views]] — the synthesis and the form that the evidence supports.
- [[research/code-structure-views/names-as-navigation-cues]] — how developers choose a file, and how names mislead.
- [[research/code-structure-views/hierarchy-drawing-comparisons]] — indented list, treemap, icicle, sunburst, and city drawings.
- [[research/code-structure-views/code-maps-and-signature-skeletons]] — ARCHITECTURE.md, C4 code level, Aider, Agentless, and tree filters.

## External sources read for the code file structure report

The code file structure report cites the following material collected on 2026-12-07:

- Xia et al. 2018, field study of program comprehension: <https://xin-xia.github.io/publication/TSE17.pdf>
- Ko, Myers, Coblenz, Aung 2006, how developers seek, relate, and collect information: <https://faculty.washington.edu/ajko/papers/Ko2006SeekRelateCollect.pdf>
- Sillito, Murphy, De Volder 2006, questions during a change task: <https://www.cs.ubc.ca/~murphy/papers/other/asking-answering-fse06.pdf>
- Piorkowski et al. 2016, information foraging in code navigation: <http://web0.cs.memphis.edu/~sdf/publications/Piorkowski_et_al_FSE_2016.pdf>
- Hofmeister, Siegmund, Holt 2017, identifier names: <https://www.infosun.fim.uni-passau.de/publications/docs/HoSeHo17.pdf>
- Kobsa 2004, user experiments with tree visualization systems: <https://www.ics.uci.edu/~kobsa/papers/2004-InfoVis-kobsa.pdf>
- Barlow and Neville 2001, comparison of 2-D hierarchy visualizations: <https://courses.ischool.berkeley.edu/i247/s02/readings/barlow.pdf>
- Stasko et al. 2000, treemap and sunburst: <https://www.cc.gatech.edu/~john.stasko/papers/ijhcs00.pdf>
- Burch et al. 2011, eye tracking of tree diagrams: <https://joules.de/files/burch_evaluation_2011.pdf>
- Wettel, Lanza, Robbes 2011, software systems as cities: <https://wettel.github.io/download/Wettel11a-icse.pdf>
- Murphy, Kersten, Findlater 2006, use of the Eclipse IDE: <https://www.cs.ubc.ca/~murphy/papers/mylar/software-eclipse-usage.pdf>
- Kersten and Murphy 2006, task context: <https://plg.uwaterloo.ca/~migod/846/papers/murphy-fse06.pdf>
- Heer and Card 2004, degree-of-interest trees: <https://idl.cs.washington.edu/files/2004-DOITree-AVI.pdf>
- LaToza, Venolia, DeLine 2006, maintaining mental models: <https://www.microsoft.com/en-us/research/wp-content/uploads/2016/02/p492-latoza.pdf>
- Dagenais et al. 2010, moving into a new software project landscape: <https://www.cs.mcgill.ca/~martin/papers/icse2010.pdf>
- Bragdon et al. 2010, Code Bubbles: <https://cs.brown.edu/people/spr/codebubbles/CHI-final.pdf>
- matklad 2021, ARCHITECTURE.md: <https://matklad.github.io/2021/02/06/ARCHITECTURE.md.html>
- C4 model, code diagram: <https://c4model.com/diagrams/code>
- Aider 2023, repository map: <https://aider.chat/2023/10/22/repomap.html>
- Xia et al. 2024, Agentless: <https://arxiv.org/pdf/2407.01489>
- Ouyang et al. 2024, RepoGraph: <https://arxiv.org/pdf/2410.14684>
- Go documentation comments: <https://go.dev/doc/comment>
- Feature-Sliced Design overview: <https://feature-sliced.design/docs/get-started/overview>
- LikeC4 model documentation: <https://likec4.dev/dsl/model/>
- Dependency-cruiser options: <https://raw.githubusercontent.com/sverweij/dependency-cruiser/main/doc/options-reference.md>
- Tempero et al., modularity and comprehension (related work): <https://juholeinonen.com/assets/pdf/tempero2024comprehensibility.pdf>

## Limits of the code file structure report

The code file structure report found no study that measures an annotated file tree or a symbol outline with human readers, and no study that links a folder layout by feature or by layer to comprehension effort. These absence statements cover two searches each. The Python, Rust, and Java conventions for a self-describing folder were not retrieved in this run; [[research/crust-presentation-deep-modules/python-surface-conventions]] covers the Python part.

_Source: briesearch run `code-file-structure-comprehension-maps` · Updated: 2026-12-12_
