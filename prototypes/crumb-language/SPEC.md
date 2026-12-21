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

| Node        | What it is                                                                              | Who states it                |
| ----------- | --------------------------------------------------------------------------------------- | ---------------------------- |
| Slice       | A group of files with one purpose. It has a crust.                                      | A reader, from the slice map |
| Spine       | A group of shared files without a crust                                                 | A reader, from the slice map |
| File        | One source file                                                                         | A reader                     |
| Definition  | A function, a method or a class                                                         | A reader                     |
| Decision    | A condition in a definition, with the lines that run when it holds and when it does not | A reader                     |
| Public name | One name that the crust of a slice exports                                              | A reader                     |
| Test        | A definition in the test group                                                          | A reader                     |
| Purpose     | One sentence that says what a slice is for                                              | A person                     |
| Term        | A word of the domain. It can point at the definition that holds it.                     | A person                     |
| Thread      | One path through the code, as an ordered list of steps                                  | A person                     |
| Step        | One definition on a thread                                                              | A person                     |
| Case        | One situation on a thread, with its result                                              | A person                     |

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

| Field     | Content                                                                                                                                                                                           |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `format`  | `crumb-graph/1`                                                                                                                                                                                   |
| `partial` | `true` when `index` holds only a part of the files. Then a missing name is not known.                                                                                                             |
| `reader`  | The name and the version of the reader                                                                                                                                                            |
| `source`  | `repo`, the `base` and `head` revisions, the path prefix that the reader left out (`strip`), and the origin of the slice map                                                                      |
| `totals`  | Files and lines of the change. `src` and `tests` are `[files, added, removed]`.                                                                                                                   |
| `nodes`   | Each slice, each spine and the test group: `name`, `kind`, `path`, `may`, `doc`, and the counts `files` and `public` as `[before, after]`                                                         |
| `links`   | Imports from one node to another: `before`, `after`, `allowed` by the slice map, `deep` (imports that go past the crust file, `[before, after]`), and the sites that are `new` or `gone`          |
| `files`   | Each changed file: `path`, `full`, `old`, `node`, `status`, `added`, `removed`, `crust`, `test`, and `outside` (changed lines outside each definition)                                            |
| `defs`    | Each changed definition: `id` (`path::name`), `kind`, `change`, the place in `base` (`b`) and in `head` (`h`) with the signature, `public`, `model`, `fields`, `flow`, `callers`, `uses`, `tests` |
| `surface` | Each public name that the change touches: `node`, `name`, `state`, `def`, `members`                                                                                                               |
| `index`   | Each definition in `head`, by file: `[name, kind, first line, last line, detail]`. `detail` has the signature, and the fields of a record.                                                        |
| `rest`    | Changed files outside the source and test folders                                                                                                                                                 |
| `notes`   | What the reader could not place or parse                                                                                                                                                          |

A graph document has no diff line. Source text is evidence, and a product keeps it beside the graph.

### Flow of a definition

A changed function or method that exists in `head` and is not in the test group has the optional field `flow`.
A class has none. Every line number is a line of the file in `head`, the same numbering as `h.line` and `h.end`.

| Field       | Content                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `decisions` | Each condition in the body of the definition, in source order. A condition in a decorator or in the signature is not read. A nested function, class or lambda is not read.                                                                                                                                                                                                                                                                                                                                                                   |
| `assigns`   | Each `name = value` with one plain name as target, and each annotated assignment with a value: `name` and `at` (first and last line)                                                                                                                                                                                                                                                                                                                                                                                                         |
| `rebinds`   | The names that the definition binds in any other way, sorted. Parameters are listed. So are the name of a nested function or class, each name that a `match` pattern binds, each target of a comprehension, and the name of a `type` statement. A nested function, lambda or class can bind a name of the definition. So each name of a `nonlocal` statement inside it is listed, and each target of `:=` inside it or in its decorators, defaults, bases and annotations. This can list a name that the nested scope binds only for itself. |
| `spans`     | The first and last line of each simple statement that covers more than one line                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `unread`    | The lines for which the conditions can be incomplete: `at` (first and last line) and `why`. The list is sorted by first line. Two ranges with the same `why` that touch or overlap are one range.                                                                                                                                                                                                                                                                                                                                            |

A decision is one `if` or `elif` statement (`kind` is `if`), one conditional expression `a if c else b` (`expr`), or one `while` statement (`while`).
An `elif` is an `if` inside the `no` part of the `if` before it.
A decision has these fields.

| Field    | Content                                                                                                                                                            |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `at`     | First and last line of the condition                                                                                                                               |
| `test`   | The condition as source text                                                                                                                                       |
| `reads`  | The names that the condition loads, sorted                                                                                                                         |
| `yes`    | First and last line of the part that runs when the condition holds. For `expr`: the lines that hold only that branch, or `null` when no line does.                 |
| `no`     | The same for the `else` part, or `null` when there is none                                                                                                         |
| `exit`   | Only for `if`. `return`, `raise`, `continue` or `break` when the last statement of the `yes` part is that statement. Otherwise `null`.                             |
| `exitNo` | The same for the `no` part                                                                                                                                         |
| `rest`   | Only for `if`. When `exit` or `exitNo` is set and statements follow the `if` in the same block: from the first of them to the end of that block. Otherwise `null`. |

A line holds only a branch of a conditional expression when the branch is the only code on it.
Before the branch, the line can hold white space, opening brackets and the word `else`.
After the branch, it can hold white space, closing brackets, a comma and a comment.
When the first or the last line of a branch also holds other code, that line is in no branch.
It gets an `unread` range of one line with the word `part`, unless the line is inside `at`.

Each range of `unread` has one of these words as `why`.

| `why`     | Lines                                                                                                                                                                                                                                                                                                                                             |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `loop`    | The lines of a `for` or `async for` statement, from the first line of its body to its last line. The `else` part is included. The items decide whether they run.                                                                                                                                                                                  |
| `handler` | The lines of each `except` handler and of the `else` part of a `try` statement. An exception decides whether they run.                                                                                                                                                                                                                            |
| `match`   | The lines of a `match` statement after the last line of its subject. A pattern decides whether they run.                                                                                                                                                                                                                                          |
| `nested`  | The lines of a nested function, lambda or class, with its decorators, also when it covers one line only. The reader does not read inside it.                                                                                                                                                                                                      |
| `operand` | The lines after the first line of an `and` or `or` expression, a comprehension or a generator expression that covers more than one line. An earlier part decides whether they run.                                                                                                                                                                |
| `part`    | A line that holds a branch of a conditional expression and other code. The conditional expression decides one part of the line.                                                                                                                                                                                                                   |
| `exit`    | The lines from the end of a statement to the end of the definition, when a `return`, `raise`, `continue` or `break` inside that statement can skip them. Also the lines of the `else` part of a `while` statement, when the body of that loop holds a `return`, a `raise`, or a `break` of that loop, outside a nested function, lambda or class. |

The rule for `exit` takes each `return`, `raise`, `continue` and `break` outside a nested function, lambda or class.
When that statement ends the `yes` or `no` part of an `if`, the rule takes the `if` in its place.
The statement that owns the block around the taken statement is the owner. An `elif` is in a block that the `if` before it owns.
The range goes from the line after the owner to the last line of the definition.
When the block is the body of the definition, there is no range, because `rest` states those lines.

## 3. The text notation

A `.crumb` file holds the reasons. One statement is one line. A line that starts with `#` is a comment.
A value is a word, or text in double quotes. A text that has no closing double quote on its line is an error. So is a double quote inside a word. A reference to a definition is `path::name`.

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
They also do not check that the line of an `at` is a condition or the result of one. `conditions` (section 5) shows what the code tests around that line.

## 5. Questions about the graph

`Crumb.query(graph, model)` answers four questions.

- **`cover(definition)`** says how the reasons cover one changed definition. The first match wins.
  `minor`: the change state is `doc` or `layout`. `gone`: it is `removed`. `thread`: it is a step. `reach`: a step calls it, directly or through other changed definitions. `test`: a test names it. `none`: nothing explains it.
- **`pastCrust`** lists the definitions of a slice that no crust exports, when a caller in another node of the graph calls them. The other node can be a slice or not.
- **`depth(slice)`** counts the layers of allowed dependencies below a slice.
- **`conditions(definition, line)`** says which conditions decide whether a line of a definition runs. It uses the graph only.
  It returns `null` when the graph holds no `flow` for the definition, or when the line is outside the definition.
  It also returns `null` when the `flow` has no `unread`, because such a flow comes from an older reader and cannot say where a condition is missing.
  Otherwise it returns the `statement` that holds the line, the `conditions`, the `inputs`, `unread` and the `calls`.

  For each decision of the definition, the first matching rule applies. A decision that matches no rule is not listed.
  1. `how` is `is`: the line is inside `at`. The line is the condition itself. `holds` is `null`.
  2. `how` is `inside`: the line is inside `yes`, and `holds` is `true`. Or the line is inside `no`, and `holds` is `false`.
  3. `how` is `after`: the line is inside `rest`. When only `exit` is set, `holds` is `false`. When only `exitNo` is set, `holds` is `true`. When both are set, the decision is not listed.

  An input is a name that a listed condition reads, with the lines of its one assignment. The definition must assign the name once, must not rebind it, and the assignment must end before the condition starts. An assignment inside the `yes` or `no` lines of a decision counts only for a condition inside the same lines.
  `unread` holds each `why` of the `unread` ranges of the flow that hold the line. A word is listed once. The order is `loop`, `handler`, `match`, `nested`, `operand`, `part`, `exit`.
  When `unread` is empty, the listed conditions are all the conditions of `if`, `elif` and `while` statements and of conditional expressions that decide the line, within the body of this definition.
  For a conditional expression, a line is inside a branch only when it holds that branch and no other code. A line that holds a branch and other code has the word `part`, unless the line is the condition.
  When `unread` is not empty, the list of conditions can be incomplete. An exception that an earlier line raises is never listed.
  `calls` holds one entry for each call site of the definition in a changed definition that has `flow`, with the conditions, the inputs and `unread` at that call site. A call site in a class body, or in a definition that the change did not touch, is not listed. `calls` does not depend on the line. It goes one hop only.
  The answer reads the syntax of one definition and one hop to a call site. It does not follow a value through a call.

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

The review page in [`../crumb-review`](../crumb-review/README.md) is the only renderer of this notation. Its drawing code is in that folder, not here.
The renderer in [`../crumb-render`](../crumb-render/README.md) writes lists and tables. It uses the change marks and draws none of the shapes.

## 7. Not defined yet

- A text form for the facts. Today they are JSON only.
- The relation to the earlier grammar in [`../crumb`](../crumb/README.md), which states slices, public operations and calls in text.
- Questions that a person can write.
- A renderer of the drawn notation that is not part of a product. [`../crumb-render`](../crumb-render/README.md) is not part of a product, but it draws no shape.
- A reader for a programming language other than Python.
- How a graph document shows a system without a change (one revision).
