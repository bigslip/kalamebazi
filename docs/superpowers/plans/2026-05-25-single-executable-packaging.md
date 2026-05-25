# Single Executable Packaging Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a `scripts/build.sh` that produces four self-contained binaries (Linux x64, macOS x64/arm64, Windows x64) and a Docker image from the Wordly Telegram bot source.

**Architecture:** esbuild bundles the ESM bot code to CJS (with `better-sqlite3` kept external); `@yao-pkg/pkg` wraps the bundle + per-platform prebuilt `.node` files into standalone executables; a multi-stage Dockerfile handles the Docker path. For each binary target, the script downloads the matching `better-sqlite3` node-v127 (Node.js 22 ABI) prebuilt from GitHub releases, drops it at `node_modules/better-sqlite3/build/Release/better_sqlite3.node`, runs pkg, then restores the original file.

**Tech Stack:** Bash, esbuild 0.28, @yao-pkg/pkg 6.19, Docker (optional), Node.js 20 (runtime for Docker), Node.js 22 (embedded in binaries via pkg).

---

## File Map

| Status | Path | Purpose |
|--------|------|---------|
| Modify | `package.json` | add `build` script, devDeps (`esbuild`, `@yao-pkg/pkg`), `pkg` config block |
| Create | `.env.example` | template for `BOT_TOKEN` / `DATABASE_PATH` |
| Create | `.dockerignore` | exclude `node_modules`, `dist`, `.env`, etc. from Docker context |
| Create | `Dockerfile` | two-stage build: prod deps → runtime image |
| Create | `scripts/build.sh` | full build automation script |

---

### Task 1: Update package.json

**Files:**
- Modify: `package.json`

- [ ] **Step 1: Add `build` script, devDependencies, and `pkg` config to `package.json`**

Open `package.json` and apply these changes:

```json
{
  "name": "wordly",
  "version": "1.0.0",
  "private": true,
  "type": "module",
  "scripts": {
    "test": "node --test tests/*.test.js tests/bot/*.test.js",
    "test:game": "node --test tests/*.test.js",
    "test:bot": "node --test tests/bot/*.test.js",
    "start": "python3 -m http.server 4173",
    "bot": "node bot/index.js",
    "bot:dev": "node --watch bot/index.js",
    "build": "bash scripts/build.sh"
  },
  "dependencies": {
    "better-sqlite3": "^12.10.0",
    "dotenv": "^17.4.2",
    "telegraf": "^4.16.3"
  },
  "devDependencies": {
    "@yao-pkg/pkg": "^6.19.0",
    "esbuild": "^0.28.0"
  },
  "pkg": {
    "assets": [
      "node_modules/better-sqlite3/build/Release/better_sqlite3.node"
    ]
  }
}
```

- [ ] **Step 2: Install devDependencies**

```bash
npm install
```

Expected: `@yao-pkg/pkg` and `esbuild` appear in `node_modules/.bin/`.

```bash
ls node_modules/.bin/pkg node_modules/.bin/esbuild
```

Expected output (both files present):
```
node_modules/.bin/esbuild
node_modules/.bin/pkg
```

- [ ] **Step 3: Commit**

```bash
git add package.json package-lock.json
git commit -m "build: add esbuild and pkg devDependencies"
```

---

### Task 2: Create .env.example and .dockerignore

**Files:**
- Create: `.env.example`
- Create: `.dockerignore`

- [ ] **Step 1: Create `.env.example`**

```
BOT_TOKEN=your_telegram_bot_token_here
DATABASE_PATH=./wordly.db
```

- [ ] **Step 2: Create `.dockerignore`**

```
node_modules
dist
.env
.git
tests
docs
scripts
*.md
```

- [ ] **Step 3: Commit**

```bash
git add .env.example .dockerignore
git commit -m "build: add .env.example and .dockerignore"
```

---

### Task 3: Create Dockerfile

**Files:**
- Create: `Dockerfile`

- [ ] **Step 1: Create `Dockerfile`**

```dockerfile
FROM node:20-alpine AS deps
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev

FROM node:20-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
COPY --from=deps /app/node_modules ./node_modules
COPY bot/ ./bot/
COPY src/ ./src/
CMD ["node", "bot/index.js"]
```

- [ ] **Step 2: Verify the Dockerfile builds (Docker must be running)**

```bash
docker build -t wordly:test .
```

Expected: build completes, image tagged `wordly:test`. The final image size should be under 200 MB.

```bash
docker images wordly:test
```

Expected output contains: `wordly   test   <id>   <size>`

- [ ] **Step 3: Commit**

```bash
git add Dockerfile
git commit -m "build: add multi-stage Dockerfile"
```

---

### Task 4: Create scripts/build.sh

**Files:**
- Create: `scripts/build.sh`

- [ ] **Step 1: Create the `scripts/` directory and `build.sh`**

```bash
mkdir -p scripts
```

Create `scripts/build.sh` with the following content:

```bash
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
PKG_TARGETS=( "node22-linux-x64"  "node22-macos-x64"  "node22-macos-arm64"  "node22-win-x64"    )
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
```

- [ ] **Step 2: Make the script executable**

```bash
chmod +x scripts/build.sh
```

- [ ] **Step 3: Commit**

```bash
git add scripts/build.sh
git commit -m "build: add build.sh for cross-platform binaries and Docker image"
```

---

### Task 5: Run the build and verify outputs

**Files:** none (verification only)

- [ ] **Step 1: Run the build script**

```bash
npm run build
```

Expected: script prints progress for esbuild, each of the four platform binaries, and Docker (if available). No errors.

- [ ] **Step 2: Verify all four binaries exist**

```bash
ls -lh dist/wordly-*
```

Expected output — four files, each roughly 70–90 MB:
```
dist/wordly-linux-x64
dist/wordly-macos-x64
dist/wordly-macos-arm64
dist/wordly-win-x64.exe
```

- [ ] **Step 3: Smoke-test the native binary (macOS)**

Run the binary without a `.env` file — it should start, load better-sqlite3, fail on the missing token, and exit with a clear message (not a segfault or "module not found"):

```bash
./dist/wordly-macos-arm64
```

Expected output (then process exits non-zero):
```
Error: BOT_TOKEN is required. Set it in your .env file.
```

If the output is instead a native crash or `Error: Could not load the "better_sqlite3" native addon`, the `.node` asset was not embedded correctly — recheck Task 1 Step 1 (the `pkg.assets` path in `package.json`) and Task 4 Step 1 (the `--config package.json` flag in the build script).

- [ ] **Step 4: Verify the original .node was restored**

After the build script finishes, the locally compiled `.node` should be back in place (the `trap cleanup EXIT` in the build script handles this):

```bash
file node_modules/better-sqlite3/build/Release/better_sqlite3.node
```

Expected: Mach-O (macOS arm64) — the original locally compiled addon, not a Linux ELF binary.

- [ ] **Step 5: Commit**

```bash
git add dist/.gitkeep 2>/dev/null || true
git commit -m "build: verify packaging pipeline end-to-end" --allow-empty
```

Actually, add `dist/` to `.gitignore` instead — binaries should not be committed:

```bash
echo "dist/" >> .gitignore
git add .gitignore
git commit -m "build: ignore dist/ directory"
```
