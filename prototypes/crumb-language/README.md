# Crumb language

Crumb describes code as a graph and binds the reasons of a person to it.
This folder holds the language only. It has no page, no diff line and no review.

- [`SPEC.md`](./SPEC.md) defines the model, the graph document, the text notation, the rules, the questions and the drawn notation.
- [`graph.schema.json`](./graph.schema.json) is the schema of the graph document.
- [`crumb.js`](./crumb.js) is the reference implementation. It has no dependency. It runs in Node and in a browser.

## Check a file of reasons

```sh
node crumb.js check graph.json reasons.crumb
```

The command prints one line for each broken rule and exits with 1. A reader writes `graph.json`. The Python reader is in [`../crumb-reader-python`](../crumb-reader-python/README.md).

## Use it from code

```js
const model = Crumb.check(graph, text) // parse, then bind. model.errors lists each broken rule.
const { cover, pastCrust, depth, conditions } = Crumb.query(graph, model)
```

`Crumb.CHANGE` holds the mark and the words of each change state.
The fourth question is `conditions(definition, line)`. It says which conditions decide whether a line runs, and where changed code calls the definition. Its field `unread` says why the list of conditions can be incomplete for that line.

## Who uses it

[`../crumb-review`](../crumb-review/README.md) is a review page that uses the language for one pull request.
[`../crumb-render`](../crumb-render/README.md) is a renderer. It writes the first screen of a review as one static HTML page, and it asks the fourth question for each marked line.
The examples in [`../crumb`](../crumb/README.md) use an earlier grammar. Section 7 of the specification lists what is not joined yet.
