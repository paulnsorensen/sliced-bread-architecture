#!/usr/bin/env bash
# Rebuild data.js for Milknado change 532 from a local clone. Usage: ./build.sh /path/to/milknado
set -euo pipefail
cd "$(dirname "$0")"
python3 extract.py \
  --repo "${1:?path of a Milknado clone}" \
  --base 46177fd953a145c9f750d53dd93139f99005079d \
  --head e5d0c0070c713a596200fde41de989d12bfe9e50 \
  --src src --tests tests --strip src/milknado/ \
  --review milknado-532.crumb \
  --name milknado --url https://github.com/paulnsorensen/milknado --number 532 \
  --out data.js
