#!/usr/bin/env bash
# Packs the renderer the way npm would publish it, installs the tarball into a
# fresh project, typechecks a consumer against the shipped types and draws a
# program on a stand-in canvas. Fails on the first error.
set -euo pipefail

repo_root="$(cd "$(dirname "$0")/.." && pwd)"
consumer_dir="$(mktemp -d)"
trap 'rm -rf "$consumer_dir"' EXIT

npm pack --silent --pack-destination "$consumer_dir" --prefix "$repo_root" >/dev/null
cp "$repo_root/scripts/package-smoke/check.ts" "$repo_root/scripts/package-smoke/tsconfig.json" "$consumer_dir/"
cd "$consumer_dir"
echo '{ "name": "package-smoke", "private": true, "type": "module" }' > package.json
npm install --silent --no-audit --no-fund ./openui-arcade-*.tgz "typescript@$(node -p "require('$repo_root/node_modules/typescript/package.json').version")"
npx tsc -p .
node out/check.js
