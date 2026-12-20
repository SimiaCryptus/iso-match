#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"

for arg in "$@"; do
  case "$arg" in
    --no-recurse) ;;
    -h|--help) echo "Usage: ./validate.sh [--no-recurse]"; exit 0 ;;
    *) echo "Unknown argument: $arg" >&2; exit 2 ;;
  esac
done

if [[ ! -f "index.html" ]]; then
  echo "ERROR: Missing index.html in $ROOT_DIR" >&2
  exit 1
fi

echo "Verified index.html exists for iso-match (pure static web; no tests configured; no-op for test/coverage)."
