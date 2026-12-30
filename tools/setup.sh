#!/usr/bin/env bash
# Once after cloning: installs the tools and switches on the checks before each
# commit and push (.githooks). Safe to run again.
set -euo pipefail
cd "$(dirname "$0")/.."
command -v bun >/dev/null || { echo "Bun is missing. Get it from https://bun.sh"; exit 1; }
command -v python3 >/dev/null || { echo "Python 3 is missing."; exit 1; }
bun install --silent --frozen-lockfile
git config core.hooksPath .githooks
echo "Ready. Checks run before each commit (a second) and each push (about 30 seconds)."
