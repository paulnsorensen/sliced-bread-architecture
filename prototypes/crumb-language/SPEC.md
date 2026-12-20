# Crumb language, version 1 (draft)

Crumb describes code as a graph and binds the reasons of a person to it.
This document defines the language. [`crumb.js`](./crumb.js) is the reference implementation.
The draft comes from one sample, [Milknado change 532](../crumb-review/README.md). Expect it to change.

The language has five parts.

1. **The model.** The kinds of node and edge.
2. **The graph document.** The facts of the model as JSON. A reader writes it from code.
3. **The text notation.** The reasons that a person writes, in a `.crumb` file.
4. **The rules.** They bind the reasons to the graph document, or reject them.
5. **The drawn notation.** The marks and shapes that show the graph.

The language has no page, no diff line and no review. Those belong to a product that uses it.

## 1. The model

| Node        | What it is                                                          | Who states it                |
| ----------- | ------------------------------------------------------------------- | ---------------------------- |
| Slice       | A group of files with one purpose. It has a crust.                  | A reader, from the slice map |
| Spine       | A group of shared files without a crust                             | A reader, from the slice map |
| File        | One source file                                                     | A reader                     |
| Definition  | A function, a method or a class                                     | A reader                     |
| Public name | One name that the crust of a slice exports                          | A reader                     |
| Test        | A definition in the test group                                      | A reader                     |
| Purpose     | One sentence that says what a slice is for                          | A person                     |
| Term        | A word of the domain. It can point at the definition that holds it. | A person                     |
| Thread      | One path through the code, as an ordered list of steps              | A person                     |
| Step        | One definition on a thread                                          | A person                     |
| Case        | One situation on a thread, with its result                          | A person                     |

| Edge               | From and to                            | Who states it                          |
| ------------------ | -------------------------------------- | -------------------------------------- |
| Contains           | Slice to file, file to definition      | A reader                               |
| Exports            | Crust to definition                    | A reader                               |
| May depend on      | Slice to slice                         | A reader, from the slice map           |
| Imports            | Slice to slice, with each import site  | A reader                               |
| Names              | Definition to definition               | A reader                               |
| Tests              | Test to definition                     | A reader                               |
| Binds              | Step to definition                     | A person. Rule 2 checks it.            |
| Decides at         | Case to one line of a step             | A person. Rules 5 and 6 check it.      |
| Sets, keeps, skips | Case to a step and the state of a term | A person. Rule 5 checks the step only. |
| Has test           | Case to test                           | A person. Rule 7 checks it.            |

### Change state

A graph document compares two revisions of a repository: `base` and `head`.
Each changed definition has one change state.

| State       | Meaning                                                                                           | Mark |
| ----------- | ------------------------------------------------------------------------------------------------- | ---- |
| `added`     | Only `head` has it                                                                                | `+`  |
| `removed`   | Only `base` has it                                                                                | `−`  |
| `moved`     | It left one file and arrived in another. `edited` says if the signature or the body also changed. | `→`  |
| `signature` | The signature or a decorator changed                                                              | `~`  |
| `body`      | Only the body changed                                                                             | `~`  |
| `doc`       | Only a comment or a docstring changed                                                             | `·`  |
| `layout`    | Only the position or the spacing changed                                                          | `·`  |

A public name can also have the state `same` (mark `=`): the name did not change, but a method of it did.
An import edge and a crust carry two counts: before and after.

### Kinds of fact

Each statement in a Crumb model is one of these kinds. A product must not show one kind as another.

| Kind                  | Example                                                           | Limit                                                                                                                                                |
| --------------------- | ----------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Read from the code    | A definition, its signature, an import                            | Exact for the two revisions                                                                                                                          |
| Named in the source   | `callers`, `uses`, `tests`                                        | A name is not a recorded call. `conf` is `import` when an import resolves the name, and `name` when only one method in the repository has that name. |
| Written, then checked | A step, a deciding line, a test of a case                         | The rules prove that the name exists. They do not prove that the sentence is true.                                                                   |
| Written, not checked  | A purpose, the sentence of a case, the states of `set` and `keep` | Nothing checks it                                                                                                                                    |
| Not known             | `before ?`, a name outside a partial index                        | Not known is different from absent                                                                                                                   |

No reader runs the code. A Crumb model holds no runtime fact.

## 2. The graph document

A graph document is one JSON object. [`graph.schema.json`](./graph.schema.json) is its schema.

| Field     | Content                                                                                                                                                                                   |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `format`  | `crumb-graph/1`                                                                                                                                                                           |
| `partial` | `true` when `index` holds only a part of the files. Then a missing name is not known.                                                                                                     |
| `reader`  | The name and the version of the reader                                                                                                                                                    |
| `source`  | `repo`, the `base` and `head` revisions, the path prefix that the reader left out (`strip`), and the origin of the slice map                                                              |
| `totals`  | Files and lines of the change. `src` and `tests` are `[files, added, removed]`.                                                                                                           |
| `nodes`   | Each slice, each spine and the test group: `name`, `kind`, `path`, `may`, `doc`, and the counts `files` and `public` as `[before, after]`                                                 |
| `links`   | Imports from one node to another: `before`, `after`, `allowed` by the slice map, `deep` (imports that go past the crust file, `[before, after]`), and the sites that are `new` or `gone`  |
| `files`   | Each changed file: `path`, `full`, `old`, `node`, `status`, `added`, `removed`, `crust`, `test`, and `outside` (changed lines outside each definition)                                    |
| `defs`    | Each changed definition: `id` (`path::name`), `kind`, `change`, the place in `base` (`b`) and in `head` (`h`) with the signature, `public`, `model`, `fields`, `callers`, `uses`, `tests` |
| `surface` | Each public name that the change touches: `node`, `name`, `state`, `def`, `members`                                                                                                       |
| `index`   | Each definition in `head`, by file: `[name, kind, first line, last line, detail]`. `detail` has the signature, and the fields of a record.                                                |
| `rest`    | Changed files outside the source and test folders                                                                                                                                         |
| `notes`   | What the reader could not place or parse                                                                                                                                                  |

A graph document has no diff line. Source text is evidence, and a product keeps it beside the graph.

## 3. The text notation

A `.crumb` file holds the reasons. One statement is one line. A line that starts with `#` is a comment.
A value is a word, or text in double quotes. A reference to a definition is `path::name`.

| Statement                                            | Where  | Meaning                                                       |
| ---------------------------------------------------- | ------ | ------------------------------------------------------------- |
| `purpose <slice> "<sentence>"`                       | Top    | What the slice is for                                         |
| `term <name> <slice> "<sentence>" [at <path::name>]` | Top    | A word of the domain, its owner, and the record that holds it |
| `thread <id> "<sentence>"`                           | Top    | Starts a thread                                               |
| `step <id> <path::name> "<sentence>"`                | Thread | The next step of the thread                                   |
| `case <id> <thread> "<sentence>"`                    | Top    | Starts a case of a thread                                     |
| `given "<sentence>"`                                 | Case   | The situation                                                 |
| `before <state> ["<sentence>"]`                      | Case   | The result in `base`. `?` means that nobody traced it.        |
| `after <state> ["<sentence>"]`                       | Case   | The result in `head`                                          |
| `at <step> <line> "<sentence>"`                      | Case   | The line of the step that decides this case                   |
| `set <step> <term> <state> -> <state>`               | Case   | The step writes a new state of the term                       |
| `keep <step> <term> <state>`                         | Case   | The step writes nothing, and the term keeps its state         |
| `skip <step> ["<sentence>"]`                         | Case   | The case does not reach the step                              |
| `test <path::name>`                                  | Case   | A test of this case                                           |

## 4. The rules

`Crumb.check(graph, text)` applies the rules. Each error starts with the line number of the statement.

1. A line starts with a keyword of section 3, is in the correct block, and has enough values.
2. A `step` names one definition in `head`.
3. A `term` with `at` names one definition in `head`.
4. A `case` names a declared thread.
5. An `at`, `set`, `keep` or `skip` names a step of the thread of its case.
6. The line of an `at` is inside the definition of its step.
7. A `test` names a definition in the test group.

The rules do not check these things yet: that a sentence is true, that a `purpose` or the owner of a `term` is a slice on the map, that `set` and `keep` name a declared term, and that an id is used once.

## 5. Questions about the graph

`Crumb.query(graph, model)` answers three questions.

- **`cover(definition)`** says how the reasons cover one changed definition. The first match wins.
  `minor`: the change state is `doc` or `layout`. `gone`: it is `removed`. `thread`: it is a step. `reach`: a step calls it, directly or through other changed definitions. `test`: a test names it. `none`: nothing explains it.
- **`pastCrust`** lists the definitions that another slice calls but no crust exports.
- **`depth(slice)`** counts the layers of allowed dependencies below a slice.

## 6. The drawn notation

| Sign                                                        | Meaning                                                                                                                               |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| The marks `+`, `~`, `→`, `−`, `·`, `=`                      | The change state, as in section 1                                                                                                     |
| Green, amber, blue, red                                     | New, changed, moved, removed. Red also marks what needs a look. Colour never carries a meaning alone: each mark has a sign or a word. |
| A row for each slice, from entry points down to shared code | The system. The order is `depth`.                                                                                                     |
| A box with a heavy border in a slice                        | The crust and its public names                                                                                                        |
| A lane for each slice, with one card for each step          | A thread. A wire joins two steps that follow each other.                                                                              |
| `◆` on a definition                                         | It is a step on a thread                                                                                                              |
| An arc between two slices                                   | The imports that the change added or removed. A dashed red arc is not allowed by the slice map, or adds imports past a crust.         |
| A chip with a state, or `not traced`                        | The result of a case in `base` and in `head`                                                                                          |
| A pinned line in a definition                               | The line that decides the selected case                                                                                               |

The review page in [`../crumb-review`](../crumb-review/README.md) is the only renderer. Its drawing code is in that folder, not here.

## 7. Not defined yet

- A text form for the facts. Today they are JSON only.
- The relation to the earlier grammar in [`../crumb`](../crumb/README.md), which states slices, public operations and calls in text.
- Questions that a person can write.
- A renderer of the drawn notation that is not part of a product.
- A reader for a programming language other than Python.
- How a graph document shows a system without a change (one revision).
