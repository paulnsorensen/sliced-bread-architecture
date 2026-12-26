# Crumb publisher

[`publish.sh`](./publish.sh) publishes one HTML file as an artifact of a pull request on GitHub.
It does not change the file.

```sh
./publish.sh [--dry-run] <file> <owner/repo> <pull request number> <artifact name>
```

It needs `gh` with a login, `jq`, `cmp`, `grep` and `tr`.

## What it does

1. It checks the file and the names. A check that fails prints one line and exits with 1.
2. It reads the head commit of the pull request.
3. It sends the file with `PUT repos/<repo>/pulls/<number>/artifacts/<name>`, as type `embedded_html`, for that commit. Then it prints one line that says the artifact is now published on the pull request.
4. It reads the list of artifacts of the pull request and takes the number of the artifact with that name. GitHub reads one artifact by its number, not by its name.
5. It reads the artifact back by number and compares the stored text with the file, byte for byte. When they are equal, it prints the artifact number and the byte count.

With `--dry-run` it does step 1 only. It prints the request that it would send and calls nothing on the network.

## When the read-back fails

The artifact is public as soon as step 3 succeeds. Steps 4 and 5 can still fail in five ways:

- The request that lists the artifacts fails.
- The list does not hold the name.
- The request that reads the artifact back fails.
- The reply has no text body.
- The stored text differs from the file. The message gives the byte count of the file and the byte count of the stored text.

In each of them the script exits with 1. It says that the artifact is published, it says which of the five happened, and it prints the command that removes the artifact. The command names the artifact by number when step 4 found the number, and by name when it did not:

```sh
gh api -X DELETE repos/<owner>/<repo>/pulls/<number>/artifacts/<artifact number> -H 'X-GitHub-Api-Version: 2026-03-10'
```

## What it refuses

- A file over 1000000 bytes. The variable `CRUMB_MAX_BYTES` changes the bound. The real limit of the GitHub preview is not known, so this bound is a guess.
- A `CRUMB_MAX_BYTES` that is not a number in base 10, that has a leading zero, or that has more than 18 digits. The shell would read a leading zero as octal.
- A file that can load another file:
  - a `<link>`, `<base>`, `<object>`, `<embed>`, `<iframe>` or `<frame>` element
  - a `<meta>` element with `http-equiv`
  - an attribute `src`, `srcset`, `poster` or `background` whose value does not start with `data:`
  - an `<image>` or `<feImage>` element whose `href` or `xlink:href` does not start with `data:`
  - a `<use>` element whose `href` or `xlink:href` does not start with `#`
  - a `<script>` element with an `href` or `xlink:href` attribute. In SVG, such an element loads the file that the attribute names.
- A repository that is not `owner/name` with letters, digits, dot, dash and underscore.
- A pull request number that is not digits.
- An artifact name that is not letters, digits, dash and underscore.

An inline `<script>`, an inline `<style>` and an `<a href>` link are allowed.

The checks read the file as bytes. A capital letter and a small letter count as the same letter. A line end or a tab counts as a space, so an attribute that spans lines is found. When `grep` fails, the script stops and sends nothing.

## Limits

- The checks read the text only. They do not parse HTML, and they do not run the page. So they do not find:
  - a `url(...)` or an `@import` in a `<style>` element or in a `style` attribute
  - an address that a script builds, for example with `fetch`, with `import` or with a new element
  - a `srcset` that starts with a `data:` address and then names another file
  - an attribute of an `<image>`, `<feImage>`, `<use>` or `<script>` element that follows a quote with no partner in the same element
- The checks also refuse some pages that load nothing. One example is a page that shows the text `src=` unescaped. The [renderer](../crumb-render/README.md) escapes the equals sign for that reason. Another example is a name that ends in one of the attribute names, such as `data-src`.
- One run without `--dry-run` is confirmed against GitHub: the script published a page of 96359 bytes on 2026-12-21, and GitHub stored the text byte for byte, with the last line end. The command that removes an artifact is not confirmed, by number or by name.
- The script reads one page of the list of artifacts. A pull request with more artifacts than one page holds can hide the name, and then step 4 fails.
- No test calls GitHub. [`tests/crumb-publish.test.mjs`](../../tests/crumb-publish.test.mjs) runs the script with `--dry-run`, and it runs the read-back against a stand-in for `gh`.
