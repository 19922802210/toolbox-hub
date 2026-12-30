#!/usr/bin/env bash
# 网页预览（Linux / macOS）/ web preview. 用法 / usage: bash scripts/preview.sh [--port 8080]
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
command -v node >/dev/null 2>&1 || { echo "没有找到 Node.js / Node.js not found" >&2; exit 2; }
exec node scripts/preview.js "$@"
