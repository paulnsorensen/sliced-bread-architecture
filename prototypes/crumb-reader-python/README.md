# Crumb reader for Python

[`read.py`](./read.py) reads two Git revisions of a Python repository and writes the facts of the change.
It reads nothing that a person wrote about the code, and it does not run the code.

```sh
python3 read.py --repo /path/to/clone --base <revision> --head <revision> \
  --src src --tests tests --strip src/package/ --name package \
  --graph graph.json --evidence evidence.json
```

- `graph.json` is a Crumb graph document. [`../crumb-language/SPEC.md`](../crumb-language/SPEC.md) defines it.
- `evidence.json` holds the diff lines of each changed file (`hunks`). A product shows them beside the graph. It also holds `bodies`: the text of each definition that has `flow`, from its first line to its last line in `head`.

The script needs Python 3.11 or later and Git. It uses no other package.

## How it reads

- It parses each `.py` file of both revisions with the `ast` module. It compares definitions by name.
- It takes the slices, their crust files and their allowed dependencies from `slices.toml` in the repository.
- A caller is a name in the source. An import resolves most names. A call through an object, such as `graph.task_attempts.fail_or_raise(...)`, is matched by its method name, and only when one method in the repository has that name. The graph document marks these matches with `conf: "name"`.
- It stops with an error when its line counts differ from `git diff --numstat`.

## Flow

Each changed function and method that exists in `head` and is not a test gets a `flow` field in the graph document.
It states the conditions inside the definition: each `if`, `elif`, conditional expression and `while`, with the lines that run when the condition holds and when it does not. It also states the plain assignments, the other bindings of names, and the statements that cover several lines. [`../crumb-language/SPEC.md`](../crumb-language/SPEC.md) defines each field.

The field `unread` lists the lines for which these conditions can be incomplete, with one word for the reason: `loop`, `handler`, `match`, `nested`, `operand`, `part` or `exit`.
A name that the definition binds in another way than a plain assignment is in `rebinds`. That includes each parameter, the name of a nested function or class, each name that a `match` pattern binds, each target of a comprehension, and the name of a `type` statement.
A nested function, lambda or class can bind a name of the definition. So `rebinds` also holds each name of a `nonlocal` statement inside it, and each target of `:=` inside it or in its decorators, defaults, bases and annotations.
A line counts for a branch of a conditional expression only when the branch is the only code on it.
A line that holds a branch and other code gets the word `part`, unless the line holds the condition.

Limits:

- These give no decision: a `match` pattern, the items of a `for` loop, an `except` handler, the parts of `and` and `or`, a comprehension filter, and a nested function, class or lambda. The reader marks the lines that they decide in `unread`.
- It does not mark a line only because an earlier line can raise an exception.
- It reads the conditions in the body of a definition. It does not read a condition in a decorator or in the signature.
- It reads syntax only. It does not follow a value through a call.
