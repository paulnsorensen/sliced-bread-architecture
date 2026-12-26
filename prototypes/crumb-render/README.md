# Crumb renderer

[`render.mjs`](./render.mjs) writes the first screen of a review as one static HTML page.
It takes documents and returns text.

## What it owns

- The order of the sections: the header with the stamp, the key, what needs a look, each thread with its cases, entry points and crusts, links between slices, models, what is not explained, and the limits.
- The words and the layout of each section, as lists and tables.
- The three labels: **From the code**, **Name match** and **Written by a person**. A label stands at the head of the list, the table or the column that it covers. Each section from "Needs a look" to "Not explained" carries at least one label when it has content. These parts carry no label: the header totals, the stamp, the words of the key and the limits. The name of a thread, the name of a case and the summary table of the cases carry no label of their own. A person wrote their words.
- The words that the key explains: slice, crust, thread, case, mark, the rules and Crumb.
- The escape of each text that comes from a document.
- The line breaks of the page. A line break follows each section, case, list item, table row, paragraph, heading and folded part. No line break is inside a block of code lines.

## What it must not do

- It reads no file, calls no network and uses no clock and no random value. The same input gives the same page.
- It has no parser and no rule. It asks the [Crumb language](../crumb-language/README.md) for the bound model and for the conditions of a line.
- It imports only `../crumb-language/crumb.js`. It knows no review product.
- The page has no script, no outside file, no font and no image. The only outside link is the pull request.
- It does not draw the notation of section 6 of the specification. It writes lists and tables only.

## How to call it

```js
import { firstScreen, toHtml } from './render.mjs'

const view = firstScreen({ graph, reasons, evidence, review, stamp })
const html = toHtml(view)
```

- `graph` is a graph document. `reasons` is the text of a `.crumb` file. `evidence.bodies` holds the text of each changed function.
- `review` holds `title`, `url`, `number` and `risks`. The link to the pull request needs a `url` that starts with `https://`.
- `stamp` holds `repo`, `base`, `head`, `reader`, `graphDigest` and `reasonsDigest`. It can also hold `evidenceDigest` and `reviewDigest`, and the page shows them when it does. The caller computes the stamp, because the renderer has no hash function.
- `firstScreen` returns the content of each section as data. It throws an error in three situations: the reasons do not match the graph, an id names two threads or two cases, or `evidence.head` is set and differs from `graph.source.head`. The `errors` field of the error holds one sentence for each fault.
- When `conditions` returns a list that can be incomplete, the page says so in a block with a border and a heading, with one reason for each word of `unread`: `loop`, `handler`, `match`, `nested`, `operand`, `part` or `exit`. A word that the renderer does not know gets the sentence "The reader does not read every condition for this line."
- The page counts and lists each call site of a definition that `conditions` does not return. Each item shows its place, the calling definition, and the label **Name match** when the reader matched the call by name.
- The list "Called from outside its slice, but not exported" holds each definition that `pastCrust` returns. A caller can be in any other node of the graph, a slice or not. An entry carries **Name match** when the reader matched each of those callers by name, and **From the code** otherwise.
- `toHtml` returns one complete HTML page.

The review product calls it from [`../crumb-review/first-screen.mjs`](../crumb-review/first-screen.mjs). [`tests/crumb-render.test.mjs`](../../tests/crumb-render.test.mjs) checks the statements above.

## Limits

- The page does not change when the code changes. The stamp says which revisions and which reasons made it.
- A line that `evidence.bodies` does not hold shows its number and the words "text not held".
- No person has tested whether this page helps a reviewer.
