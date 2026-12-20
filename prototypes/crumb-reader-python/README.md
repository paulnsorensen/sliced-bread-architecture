# Crumb reader for Python

[`read.py`](./read.py) reads two Git revisions of a Python repository and writes the facts of the change.
It reads nothing that a person wrote about the code, and it does not run the code.

```sh
python3 read.py --repo /path/to/clone --base <revision> --head <revision> \
  --src src --tests tests --strip src/package/ --name package \
  --graph graph.json --evidence evidence.json
```

- `graph.json` is a Crumb graph document. [`../crumb-language/SPEC.md`](../crumb-language/SPEC.md) defines it.
- `evidence.json` holds the diff lines of each changed file. A product shows them beside the graph.

The script needs Python 3.11 or later and Git. It uses no other package.

## How it reads

- It parses each `.py` file of both revisions with the `ast` module. It compares definitions by name.
- It takes the slices, their crust files and their allowed dependencies from `slices.toml` in the repository.
- A caller is a name in the source. An import resolves most names. A call through an object, such as `graph.task_attempts.fail_or_raise(...)`, is matched by its method name, and only when one method in the repository has that name. The graph document marks these matches with `conf: "name"`.
- It stops with an error when its line counts differ from `git diff --numstat`.
