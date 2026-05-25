#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR/.."  # always run from project root

echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "  Wordly Bot — Build"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"

# ── Prerequisites ───────────────────────────────────────
command -v node >/dev/null 2>&1 || { echo "Error: node not found"; exit 1; }
command -v npm  >/dev/null 2>&1 || { echo "Error: npm not found";  exit 1; }
command -v curl >/dev/null 2>&1 || { echo "Error: curl not found"; exit 1; }

# ── Install devDeps ─────────────────────────────────────
echo ""
echo "▸ Installing build dependencies..."
npm install --include=dev --silent

# ── Bundle ──────────────────────────────────────────────
echo ""
echo "▸ Bundling with esbuild..."
rm -rf dist
mkdir -p dist

node_modules/.bin/esbuild bot/index.js \
  --bundle \
  --platform=node \
  --format=cjs \
  --target=node22 \
  --outfile=dist/bundle.cjs \
  --external:better-sqlite3

echo "  ✓ dist/bundle.cjs ($(du -sh dist/bundle.cjs | cut -f1))"

# ── Native addon setup ──────────────────────────────────
BSQ3_VERSION=$(node -e "
  console.log(
    JSON.parse(require('fs').readFileSync(
      'node_modules/better-sqlite3/package.json', 'utf8'
    )).version
  )
")
BSQ3_ABI=127   # Node.js 22 module ABI
BSQ3_NODE_PATH="node_modules/better-sqlite3/build/Release/better_sqlite3.node"
BSQ3_BASE_URL="https://github.com/WiseLibs/better-sqlite3/releases/download/v${BSQ3_VERSION}"

# Back up the locally compiled .node so it can be restored when the script exits
if [ -f "$BSQ3_NODE_PATH" ]; then
  cp "$BSQ3_NODE_PATH" "${BSQ3_NODE_PATH}.bak"
fi

cleanup() {
  if [ -f "${BSQ3_NODE_PATH}.bak" ]; then
    mv "${BSQ3_NODE_PATH}.bak" "$BSQ3_NODE_PATH"
  fi
}
trap cleanup EXIT

# ── Platform binaries ───────────────────────────────────
# Parallel arrays — indices must stay in sync
PKG_TARGETS=(  "node22-linux-x64"  "node22-macos-x64"  "node22-macos-arm64"  "node22-win-x64"    )
PREBUILD_OS=(  "linux-x64"         "darwin-x64"         "darwin-arm64"         "win32-x64"         )
OUTPUT_FILES=( "wordly-linux-x64"  "wordly-macos-x64"   "wordly-macos-arm64"   "wordly-win-x64.exe")

echo ""
echo "▸ Building platform binaries (better-sqlite3 v${BSQ3_VERSION}, node-v${BSQ3_ABI})..."

for i in "${!PKG_TARGETS[@]}"; do
  PKG_TARGET="${PKG_TARGETS[$i]}"
  PREBUILD_OS_NAME="${PREBUILD_OS[$i]}"
  OUTPUT_FILE="${OUTPUT_FILES[$i]}"

  echo ""
  echo "  [$((i+1))/4] ${OUTPUT_FILE}"

  # Download the matching prebuilt .node for this platform
  PREBUILD_URL="${BSQ3_BASE_URL}/better-sqlite3-v${BSQ3_VERSION}-node-v${BSQ3_ABI}-${PREBUILD_OS_NAME}.tar.gz"
  TMPDIR_PREBUILD=$(mktemp -d)
  curl -sL --fail "$PREBUILD_URL" | tar xz -C "$TMPDIR_PREBUILD"
  cp "$TMPDIR_PREBUILD/build/Release/better_sqlite3.node" "$BSQ3_NODE_PATH"
  rm -rf "$TMPDIR_PREBUILD"

  # Build binary
  node_modules/.bin/pkg dist/bundle.cjs \
    --config package.json \
    --target "$PKG_TARGET" \
    --output "dist/${OUTPUT_FILE}"

  echo "  ✓ dist/${OUTPUT_FILE} ($(du -sh "dist/${OUTPUT_FILE}" | cut -f1))"
done

# ── Docker image ─────────────────────────────────────────
echo ""
if command -v docker >/dev/null 2>&1; then
  echo "▸ Building Docker image..."
  docker build -t wordly:latest .
  echo "  ✓ wordly:latest"
else
  echo "▸ Docker not found — skipping image build"
fi

# ── Summary ───────────────────────────────────────────────
echo ""
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "  Build complete!"
echo ""
echo "  Artifacts in dist/:"
ls -lh dist/ | grep -v "bundle.cjs" | grep -v "^total"
echo ""
echo "  Handover (binary):"
echo "    1. Copy the binary for the target OS"
echo "    2. cp .env.example .env && edit .env (set BOT_TOKEN)"
echo "    3. Run:  ./wordly-linux-x64"
echo ""
echo "  Handover (Docker):"
echo "    docker build -t wordly . && docker run --env-file .env wordly"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
