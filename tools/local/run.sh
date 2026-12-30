#!/usr/bin/env bash
# Local checks without Muse. Usage: tools/local/run.sh test | types | serve | all | platform | lint
#   LOCAL_SAVE=1  turns the demo overlay off, so changes are saved to an
#                 in-memory sheet (used by the saving tests).
set -euo pipefail
root="$(cd "$(dirname "$0")/../.." && pwd)"
# The platform build rules are plain checks on the repository itself: no
# copy and no install, so they run before any of that is set up.
if [ "${1:-}" = "platform" ]; then exec python3 "$root/tools/check_platform.py"; fi
run_lint() {
  cd "$root"
  [ -x node_modules/.bin/biome ] || bun install --silent --frozen-lockfile
  # Warnings are known and don't fail; errors do.
  node_modules/.bin/biome check --diagnostic-level=error .
}
if [ "${1:-}" = "lint" ]; then run_lint; exit 0; fi
work="${LOCAL_WORK:-$root/.local/app}"
mkdir -p "$work"
for d in client server drizzle; do rm -rf "${work:?}/$d"; cp -R "$root/app/$d" "$work/$d"; done
rm -rf "$work/tools"; mkdir -p "$work/tools"; cp -R "$root/tools/local" "$work/tools/local"
cat > "$work/tsconfig.base.json" <<'JSON'
{ "compilerOptions": { "target": "ES2022", "module": "ESNext", "moduleResolution": "bundler", "strict": true,
  "noUncheckedIndexedAccess": true, "noUnusedLocals": true, "noUnusedParameters": true, "skipLibCheck": true, "verbatimModuleSyntax": true, "noEmit": true,
  "allowImportingTsExtensions": true, "esModuleInterop": true, "isolatedModules": true } }
JSON
mkdir -p "$work/server/.generated"
sed '/^function describeGwsCall/,$d' "$work/server/src/privileged.ts" | sed -e 's/definePrivilegedHandlers, //' -e '/^  definePrivilegedHandlers,$/d' > "$work/server/.generated/privileged.contract.ts"
# The real build resolves this alias; a plain path works in every Bun version.
sed -i.bak 's#"@space/privileged"#"../.generated/privileged.contract"#' "$work/server/src/actions.ts" && rm -f "$work/server/src/actions.ts.bak"
cp "$root/app/space.json" "$work/space.json"
python3 - "$work" "$root" <<'PY'
import json, sys
work, root = sys.argv[1:]
p = json.load(open(f"{root}/app/package.json"))
p["dependencies"]["@hatch/space-sdk"] = "file:./tools/local/sdk"
p["dependencies"]["lucide-react"] = "1.24.0"
p["devDependencies"]["bun-plugin-tailwind"] = "0.1.2"
p["devDependencies"]["@types/bun"] = "1.3.0"
p["devDependencies"]["bun-types"] = "1.3.0"
json.dump(p, open(f"{work}/package.json", "w"), indent=2)
import os
# A copy whose name ends in -demo shows the made-up household.
p = json.load(open(f"{work}/space.json"))
p["slug"] = "local" if os.environ.get("LOCAL_SAVE") == "1" else "local-demo"
json.dump(p, open(f"{work}/space.json", "w"))
PY
cd "$work"
cat > tsconfig.json <<'JSON'
{ "extends": "./tsconfig.base.json", "compilerOptions": { "jsx": "react-jsx", "paths": {
  "@space/server/*": ["./server/src/*"], "@space/privileged": ["./server/.generated/privileged.contract.ts"] } } }
JSON
bun install --silent
export LOCAL_APP_DIR="$work"
case "${1:-all}" in
  test) bun test client ;;
  types) bun x tsc -p client/tsconfig.json && bun x tsc -p server/tsconfig.json ;;
  serve) bun tools/local/serve.ts ;;
  all) (run_lint); bun x tsc -p client/tsconfig.json; bun x tsc -p server/tsconfig.json; bun test client ;;
  *) shift 0; "$@" ;;
esac
