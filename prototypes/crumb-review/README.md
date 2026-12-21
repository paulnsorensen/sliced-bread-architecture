# Crumb review: read a change from its code

This prototype draws one real change: [Milknado change 532](https://github.com/paulnsorensen/milknado/pull/532), 72 source files.
A reader takes the facts from both revisions of the code. A person writes only the reasons. The Crumb language checks the reasons against the facts.
The earlier prototype in [`../crumb`](../crumb/README.md) is a model that a person writes in full.

Open [index.html](./index.html) in a browser. It works offline. Only the links to GitHub need a network connection. The page loads [`../crumb-language/crumb.js`](../crumb-language/crumb.js), so keep the two folders side by side.

## What a reviewer can do

1. **Read the system.** Each touched slice is a row. The row shows its purpose, its changed files, the change of its public names and what is not explained. An arc is a set of imports that the change added or removed.
2. **Follow a thread.** Select **It fails once. Three attempts are allowed.** The steps are real functions in two slices. Step 12 shows line 232, which decides this case. Select the step to see that line in the diff.
3. **Open a slice.** Select **graph**. The crust box lists 8 public names that the change touches. It also lists 6 methods that code outside the slice calls but the crust does not export.
4. **Open a definition.** The right column shows the signature before and after, the diff of that definition, who names it, and which tests name it.
5. **Record the review.** Mark a definition, a file or a case as looked at, or ask a question. **Export review** gives the result as Markdown.

## Three kinds of fact

- **Read from the code.** Slices, public names, definitions, signatures, diffs and imports. The [Python reader](../crumb-reader-python/README.md) parses both revisions. The slice names come from the `slices.toml` file of the repository.
- **Named in the source.** Who names a definition, and which tests name it. A name in the source is not a recorded call.
- **Written by a person, then checked.** Threads, cases, terms and purposes in [`milknado-532.crumb`](./milknado-532.crumb). The [Crumb language](../crumb-language/SPEC.md) rejects the file when a step, a line or a test is not in the code. It cannot check that a sentence is true.

Crumb did not run the code or the tests.

## The reasons file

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
- The language has no `title` and no `risk`. They belong to one review, so they are in [`milknado-532.review.json`](./milknado-532.review.json).

## Five parts

Crumb was one folder. It is now five, and each part has one job.

| Part               | Folder                                                       | What it owns                                                                                                                   |
| ------------------ | ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------ |
| The language       | [`../crumb-language`](../crumb-language/README.md)           | The model, the graph document and its schema, the text notation, the rules, the questions about the graph and the change marks |
| A reader           | [`../crumb-reader-python`](../crumb-reader-python/README.md) | Python syntax, Git diffs and `slices.toml`. It writes a graph document, and the source lines beside it.                        |
| The renderer       | [`../crumb-render`](../crumb-render/README.md)               | The first screen of a review as one static HTML page. It takes documents and returns text.                                     |
| The publisher      | [`../crumb-publish`](../crumb-publish/README.md)             | The checks on one file, and the request that makes it an artifact of a pull request. It does not change the file.              |
| The review product | This folder                                                  | The page and its order, the diff lines and signatures as evidence, the review record, and what belongs to one review           |

The parts depend in one direction. The language uses nothing. The reader writes the format of the language and reads no reasons. The renderer imports only the language. The publisher knows no Crumb document. The page asks the language and has no parser and no rule of its own. [`tests/crumb-language.test.mjs`](../../tests/crumb-language.test.mjs) and [`tests/crumb-render.test.mjs`](../../tests/crumb-render.test.mjs) check these statements.

`data.js` keeps the parts apart under four keys:

- `graph` is the graph document from the reader. Its index holds only the files that the reasons name, so it says `partial`.
- `reasons` is the text of [`milknado-532.crumb`](./milknado-532.crumb). The page binds it to the graph with `Crumb.bind` when it opens.
- `evidence` holds the diff lines. It also holds the text of each changed function, so that a page can show the lines around a condition.
- `review` is [`milknado-532.review.json`](./milknado-532.review.json): the title, the pull request, and the risk that a reviewer wrote for two cases.

### The static first screen

```sh
node first-screen.mjs data.js /tmp/first-screen.html &&
  ../crumb-publish/publish.sh /tmp/first-screen.html <owner/repo> <pull request number> <artifact name>
```

The first command writes one HTML file with no script. It shows the threads and their cases first, with the conditions that the code tests around each marked line. It reads `data.js` as text and does not run it.
It exits with 1 when `data.js` is not a Crumb review bundle, when the reasons do not match the graph, or when the evidence is from another revision than the graph. A run that fails removes an existing output file, so that an older page cannot be published by mistake.
The second command publishes that file as an artifact of a pull request. The `&&` runs it only when the first command succeeds. Run it with `--dry-run` first.
The file is not kept in the repository, because it is generated.

### What the cut does not do yet

- The page still holds the code that draws the notation: the system, a slice, a thread, the wires and the arcs, about 630 lines of `app.js`. The specification defines the marks and the shapes, but the language still has no renderer of the drawn notation. The new renderer writes lists and tables only.
- Two grammars use the name `.crumb`. The examples in [`../crumb`](../crumb/README.md) use an earlier grammar and their own JavaScript parser. Only `set` and `keep` have the same form in both.
- The facts have no text form. The graph document is JSON.
- The views are fixed pages. A person cannot write a new question about the graph.

## Rebuild the facts

```sh
./build.sh /path/to/a/milknado/clone
```

The script runs three steps: the reader, then `node ../crumb-language/crumb.js check`, then [`bundle.mjs`](./bundle.mjs), which writes `data.js`. It stops at the first step that fails. It needs Python 3.11 or later, Git and Node.

## Limits

- A call through an object, such as `graph.task_attempts.fail_or_raise(...)`, is matched by its method name. The match is made only when one method in the repository has that name. The page marks these matches.
- “Not explained” means that no thread reaches the definition and no test names it directly. A test can still reach it through another call.
- The slice map of Milknado was added after change 532. The paths of this change fit it, and the page states the revision of the map.
- The purposes in the reasons file are drafts. The owner of Milknado must correct them.
- No person has tested whether this page helps a reviewer.
