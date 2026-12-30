#!/usr/bin/env bash
# Every check a pull request has to pass. GitHub runs this same script.
#   tools/check.sh           everything, about 40 seconds (runs before each push)
#   tools/check.sh --quick   what takes a second (runs before each commit)
set -uo pipefail
cd "$(dirname "$0")/.."
failed=()
step() {
  local name="$1" out; shift
  if out=$("$@" 2>&1); then echo "ok    $name"; else
    echo "FAIL  $name"; echo "$out" | grep -v '(pass)' | tail -n 60; failed+=("$name")
  fi
}
step "No private details" python3 tools/check_private.py
step "Platform build rules" python3 tools/check_platform.py
step "Imported packages" python3 tools/check_imports.py
step "Lint and format" tools/local/run.sh lint
step "Every action and page has a test" python3 tools/check_tests.py --reach
if [ "${1:-}" != "--quick" ]; then
  step "Release files agree" python3 tools/release/cut.py --check --branch "${TARGET:-}"
  step "Install script" python3 -m unittest discover tools/release
  step "Import check tests" python3 -m unittest discover -s tools -p "test_*.py"
  step "Types" tools/local/run.sh types
  cover() { echo "--coverage --coverage-reporter=text --coverage-reporter=lcov --coverage-dir=$PWD/.local/cover/$1"; }
  # shellcheck disable=SC2046
  step "App tests" tools/local/run.sh bun test client server $(cover app)
  # shellcheck disable=SC2046
  step "Saving tests" env LOCAL_SAVE=1 tools/local/run.sh bun test tools/local $(cover save)
  step "Tests cover as much as before" python3 tools/check_tests.py --coverage .local/cover/{app,save}/lcov.info
  step "The change has a test" python3 tools/check_tests.py --changes
fi
[ ${#failed[@]} -eq 0 ] && { echo "All good."; exit 0; }
echo "Failed: ${failed[*]}. Layout and import order: bun run lint:fix"
exit 1
