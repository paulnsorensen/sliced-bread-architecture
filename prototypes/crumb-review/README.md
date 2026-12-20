# Crumb review: read a change from its code

This prototype draws one real change: [Milknado change 532](https://github.com/paulnsorensen/milknado/pull/532), 72 source files.
A script reads both revisions of the code and writes the facts. A person writes only the reasons.
The earlier prototype in [`../crumb`](../crumb/README.md) is a model that a person writes in full.

Open [index.html](./index.html) in a browser. It works offline. Only the links to GitHub need a network connection.

## What a reviewer can do

1. **Read the system.** Each touched slice is a row. The row shows its purpose, its changed files, the change of its public names and what is not explained. An arc is a set of imports that the change added or removed.
2. **Follow a thread.** Select **It fails once. Three attempts are allowed.** The steps are real functions in two slices. Step 12 shows line 232, which decides this case. Select the step to see that line in the diff.
3. **Open a slice.** Select **graph**. The crust box lists 8 public names that the change touches. It also lists 6 methods that another slice calls but the crust does not export.
4. **Open a definition.** The right column shows the signature before and after, the diff of that definition, who names it, and which tests name it.
5. **Record the review.** Mark a definition, a file or a case as looked at, or ask a question. **Export review** gives the result as Markdown.

## Three kinds of fact

- **Read from the code.** Slices, public names, definitions, signatures, diffs and imports. [`extract.py`](./extract.py) parses both revisions. The slice names come from the `slices.toml` file of the repository.
- **Named in the source.** Who names a definition, and which tests name it. A name in the source is not a recorded call.
- **Written by a person, then checked.** Threads, cases, terms and purposes in [`milknado-532.crumb`](./milknado-532.crumb). The extractor rejects the file when a step, a line or a test is not in the code. It cannot check that a sentence is true.

Crumb did not run the code or the tests.

## The review file

```text
thread fail "A worker reports that a task failed"
  step count domains/graph/_task_attempts.py::_finish_counted_failure "The graph counts the failure and picks the next status."
  step free  domains/graph/_owner_release.py::release "The graph gives the node back so that a later run can claim it."

case retry fail "It fails once. Three attempts are allowed."
  given "budget 3 · 0 counted failures · start confirmed"
  before failed "Each failed task ended as failed."
  after pending "A later run claims the node and the task runs again."
  at count 232 "1 of 3 is below the budget, so the graph releases the node."
  set free Task running -> pending
  test tests/test_attempt_publication_edges.py::test_exception_after_exec_counts_once
```

- `step` binds a name to one definition after the change. `at` binds a case to one line in that definition.
- `set` records a write. `keep` records that the case writes nothing. `skip` records that the case does not reach a step.
- `before ?` means that nobody traced the path in the code before the change.
- `term` and `purpose` give the domain words. A `term` can point at the record that holds it.

## Language and product

This folder holds two things. A graph language describes code: a model, two notations and rules. A review product uses that language to help a person read one change. Today the two are mixed in the same files.

| Part                                                                                                       | Where it is today                                                           | Kind                                |
| ---------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- | ----------------------------------- |
| The model: slices, crusts, definitions, terms, threads, steps, cases and tests, and the edges between them | The records of `data.js`. No written schema.                                | Language                            |
| The change state of each node and edge: new, removed, moved, signature, body                               | `data.js`                                                                   | Language                            |
| The kind of each fact: read, named, written then checked, not known                                        | The text of the page only                                                   | Language                            |
| The text notation: 15 keywords                                                                             | `milknado-532.crumb`, read by `parse_review` in `extract.py`                | Language                            |
| The rules: a step, a line and a test must be in the code                                                   | `build` in `extract.py`                                                     | Language                            |
| The drawn notation: change marks, crust box, lanes, wires, arcs and state chips                            | `index.html` and 631 lines of `app.js`                                      | Language                            |
| Questions about the graph: what a thread reaches, what is called past a crust                              | 128 lines of `app.js`                                                       | Language                            |
| Reading a repository: Python syntax, Git diffs and `slices.toml`                                           | About 450 lines of `extract.py`                                             | Reader for one programming language |
| The order of the page: threads, crusts, slices, models, then the remainder                                 | The left column, 268 lines of `app.js`                                      | Product                             |
| Evidence: diff lines, signatures before and after, links to GitHub                                         | The right column, 444 lines of `app.js`, and 12,317 diff lines in `data.js` | Product                             |
| The review record: marks, notes, progress and the export                                                   | 209 lines of `app.js` and the storage of the browser                        | Product                             |
| The `title` and `risk` statements                                                                          | `milknado-532.crumb`                                                        | Product                             |

`app.js` has 1,757 lines. 631 draw the graph, 128 answer questions about it, 921 are the review product and 77 are shared helpers.

The review file has 127 statements. 115 describe the code after the change, and they stay true after the change merges. 9 `before` statements describe the earlier revision. 3 belong to one review: 1 `title` and 2 `risk`.

Five things do not fit yet:

- Two grammars use the name `.crumb`. The examples in [`../crumb`](../crumb/README.md) use 15 keywords and a JavaScript parser. This folder uses 15 keywords and a Python parser. The two share 7 keywords, and only `set` and `keep` have the same form in both.
- The earlier grammar states slices, public operations and calls. Here the extractor reads those facts, and they have no text form. They are JSON in `data.js`.
- The rules run inside the Python extractor. Nothing else can check a `.crumb` file.
- The views are fixed pages. A person cannot write a new question about the graph.
- No document defines the model, the grammar or the drawn notation. The legend on the page is the only definition.

A possible cut has three parts. It is a proposal, not a decision.

- **Crumb, the language.** A written schema of the model, one grammar for the facts and the reasons, a checker that reads the schema, and the drawn notation.
- **A reader for each programming language.** It writes the schema from code. The Python reader is the first.
- **Crumb review, the product.** The page, its order, the evidence and the review record.

## Rebuild the facts

```sh
./build.sh /path/to/a/milknado/clone
```

The script needs Python 3.11 or later and Git. It uses no other package. It reads Python source only.

## Limits

- A call through an object, such as `graph.task_attempts.fail_or_raise(...)`, is matched by its method name. The match is made only when one method in the repository has that name. The page marks these matches.
- “Not explained” means that no thread reaches the definition and no test names it directly. A test can still reach it through another call.
- The slice map of Milknado was added after change 532. The paths of this change fit it, and the page states the revision of the map.
- The purposes in the review file are drafts. The owner of Milknado must correct them.
- No person has tested whether this page helps a reviewer.
