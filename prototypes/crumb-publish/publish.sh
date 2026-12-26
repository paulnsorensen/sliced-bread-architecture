#!/usr/bin/env bash
# Publish one HTML file as an artifact of a pull request. The script does not change the file.
# Usage: publish.sh [--dry-run] <file> <owner/repo> <pull request number> <artifact name>
# CRUMB_MAX_BYTES changes the size bound. README.md states what the checks do not cover.
set -euo pipefail

die() {
  echo "publish.sh: $*" >&2
  exit 1
}

dry=0
if [[ "${1:-}" == --dry-run ]]; then
  dry=1
  shift
fi
[[ $# -eq 4 ]] || die "usage: publish.sh [--dry-run] <file> <owner/repo> <pull request number> <artifact name>"
file="$1" repo="$2" number="$3" name="$4"
max="${CRUMB_MAX_BYTES:-1000000}"

[[ -f "$file" && -r "$file" ]] || die "cannot read the file $file"
# A leading zero is refused, because the shell reads such a number as octal.
[[ "$max" =~ ^(0|[1-9][0-9]{0,17})$ ]] || die "CRUMB_MAX_BYTES must be a number of bytes in base 10, with no leading zero and at most 18 digits"
[[ "$repo" =~ ^[A-Za-z0-9._-]+/[A-Za-z0-9._-]+$ ]] || die "the repository must be owner/name with letters, digits, dot, dash and underscore"
[[ "$number" =~ ^[0-9]+$ ]] || die "the pull request number must be digits"
[[ "$name" =~ ^[A-Za-z0-9_-]+$ ]] || die "the artifact name must be letters, digits, dash and underscore"

bytes="$(wc -c <"$file")"
bytes="${bytes//[[:space:]]/}"
((bytes <= max)) || die "$file has $bytes bytes, and the bound is $max"

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

# The checks read the file as bytes on one line. A line end, a tab or a form feed becomes a space,
# so an element or an attribute that spans lines still matches.
LC_ALL=C tr '\n\r\t\f' '    ' <"$file" >"$work/flat"

# Run grep on standard input. A capital letter and a small letter count as the same letter.
# Status 1 means no match. A higher status is an error, and it stops the script.
scan() {
  local status=0
  LC_ALL=C grep -aiE "$@" || status=$?
  ((status <= 1)) || die "grep failed with status $status, so the checks did not finish. Nothing was sent."
  return "$status"
}

# Print each start tag of the elements named in $1: from the name to the first > outside quotes.
tags() {
  scan -o "<($1)[[:space:]/]([^>\"']|\"[^\"]*\"|'[^']*')*" <"$work/flat" || true
}

# True when standard input holds an attribute named in $1 whose value does not start with $2.
# White space around the equals sign and one quote before the value are allowed.
other() {
  local start="($1)[[:space:]]*=[[:space:]]*[\"']?"
  scan -o "$start.{0,5}" >"$work/values" || true
  scan -qv "^$start$2" <"$work/values"
}

# A page that loads another file is refused, as far as checks on the text can tell.
for element in link base object embed iframe frame; do
  if scan -q "<$element([[:space:]/>]|\$)" <"$work/flat"; then
    die "$file has a <$element> element, which can make the page load another file"
  fi
done
if scan -q '<meta[[:space:]/].*http-equiv[[:space:]]*=' <"$work/flat"; then
  die "$file has a <meta> element with http-equiv, which can make the page load another page"
fi
if other 'src|srcset|poster|background' 'data:' <"$work/flat"; then
  die "$file has a src, srcset, poster or background that is not a data: address, so it loads another file"
fi
tags 'image|feImage' >"$work/tags"
if other 'href' 'data:' <"$work/tags"; then
  die "$file has an <image> or <feImage> element with an href that is not a data: address, so it loads another file"
fi
tags 'use' >"$work/tags"
if other 'href' '#' <"$work/tags"; then
  die "$file has a <use> element with an href that does not start with #, so it can load another file"
fi
# In SVG, a <script> element loads the file that its href names. An inline script has no href.
tags 'script' >"$work/tags"
if scan -q 'href[[:space:]]*=' <"$work/tags"; then
  die "$file has a <script> element with an href, so it can load another file"
fi

url="repos/$repo/pulls/$number/artifacts/$name"
version='X-GitHub-Api-Version: 2026-03-10'
# gh reads standard input for the name "-", so a name that starts with a dash gets ./ in front.
body="body=@${file/#-/./-}"

if ((dry)); then
  echo "dry run: $file has $bytes bytes and passes the checks. Nothing was sent."
  echo "would read the head commit: gh api repos/$repo/pulls/$number --jq .head.sha"
  echo "would send: gh api -X PUT $url -H '$version' -f type=embedded_html -F $body -f commit_oid=<head commit>"
  exit 0
fi

sha="$(gh api "repos/$repo/pulls/$number" --jq .head.sha)"
[[ "$sha" =~ ^[0-9a-f]{40,64}$ ]] || die "GitHub gave no head commit for pull request $number of $repo"
gh api -X PUT "$url" -H "$version" -f type=embedded_html -F "$body" -f "commit_oid=$sha" >/dev/null
echo "the artifact $name is now published on pull request $number of $repo, at commit ${sha:0:8}"

# From here on the artifact is public. A failure says so, and it gives the command that removes the artifact.
list="repos/$repo/pulls/$number/artifacts"
remove="$url"
published_but() {
  echo "publish.sh: the artifact $name IS published on pull request $number of $repo, but $*" >&2
  echo "publish.sh: to remove it, run: gh api -X DELETE $remove -H '$version'" >&2
  exit 1
}

# GitHub reads one artifact by its number, not by its name. The list of artifacts gives the number.
artifact="$(gh api "$list" -H "$version" --jq ".[] | select(.name == \"$name\") | .number")" ||
  published_but "the request that lists the artifacts failed"
[[ "$artifact" =~ ^[0-9]+$ ]] || published_but "the list of artifacts does not hold the name $name"
remove="$list/$artifact"

# Read the artifact back. The stored text must equal the file, byte for byte.
gh api "$list/$artifact" -H "$version" >"$work/reply.json" || published_but "the request that reads it back failed"
# The jq filter strings passes the body only when it is a string, so jq fails for any other reply.
jq -ej '.artifact.body | strings' "$work/reply.json" >"$work/stored.html" || published_but "the reply to the read-back has no text body"
stored="$(wc -c <"$work/stored.html")"
stored="${stored//[[:space:]]/}"
differs=0
cmp -s -- "$file" "$work/stored.html" || differs=$?
((differs <= 1)) || published_but "cmp failed with status $differs, so the stored text was not compared with $file"
((differs == 0)) || published_but "the stored text differs from $file: the file has $bytes bytes and the stored text has $stored bytes"
echo "read back artifact $artifact ($name) of $repo#$number: the stored text equals $file, $bytes bytes"
