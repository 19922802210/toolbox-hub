#!/usr/bin/env bash
# 一键验收（Linux / macOS）/ one-command acceptance. 用法 / usage: bash scripts/accept.sh [--only a,b] [--quick]
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
if ! command -v node >/dev/null 2>&1; then
  echo "没有找到 Node.js。请安装 Node 22.13 或更高版本（https://nodejs.org）/ Node.js not found; install Node 22.13+" >&2
  exit 2
fi
if [ ! -d node_modules ] && [ -f package.json ]; then npm install --no-audit --no-fund --silent; fi
exec node scripts/acceptance.js "$@"
