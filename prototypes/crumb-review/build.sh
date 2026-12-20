#!/usr/bin/env bash
# Rebuild data.js for Milknado change 532 from a local clone. Usage: ./build.sh /path/to/milknado
set -euo pipefail
cd "$(dirname "$0")"
repo="${1:?path of a Milknado clone}"
work="$(mktemp -d)"
trap 'rm -r "$work"' EXIT

# 1. The reader takes the facts from the code. It reads nothing that a person wrote.
python3 ../crumb-reader-python/read.py \
  --repo "$repo" \
  --base 46177fd953a145c9f750d53dd93139f99005079d \
  --head e5d0c0070c713a596200fde41de989d12bfe9e50 \
  --src src --tests tests --strip src/milknado/ --name milknado \
  --graph "$work/graph.json" --evidence "$work/evidence.json"

# 2. The language checks the reasons against the facts.
node ../crumb-language/crumb.js check "$work/graph.json" milknado-532.crumb

# 3. The review product adds the diff lines and the review record for the offline page.
node bundle.mjs "$work/graph.json" "$work/evidence.json" \
  milknado-532.crumb milknado-532.review.json data.js
