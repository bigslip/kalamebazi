# Single Executable Packaging Design

**Date:** 2026-05-25  
**Goal:** Package the Wordly Telegram bot (`bot/index.js`) as a single executable for each major platform, plus a Docker image, deliverable via one build script.

---

## Context

The bot is a Node.js ESM project (`"type": "module"`) using Telegraf, better-sqlite3 (native C++ addon), and dotenv. Word banks live in `src/words.js` (EN, static import) and `src/words-fa.js` (FA, dynamic import). The SQLite DB is created at runtime at a path from `DATABASE_PATH` env var (defaults to `./wordly.db`).

---

## Architecture

Three new files are added to the project root:

```
scripts/build.sh     ← single script the developer runs
Dockerfile           ← multi-stage Docker build
.dockerignore        ← excludes node_modules, dist, .env from Docker context
```

Two devDependencies are added to `package.json`: `esbuild` and `@yao-pkg/pkg`. A `"build"` npm script entry is added as a convenience alias for `bash scripts/build.sh`.

---

## Key Insight: better-sqlite3 Prebuilds

`better-sqlite3` does NOT ship prebuilds inside its npm package. On `npm install` it tries `prebuild-install`, then falls back to compiling from source. The locally compiled `.node` is in `build/Release/` and is tied to the installed Node.js ABI version (v115 = Node.js 20).

Because there are no GitHub release prebuilts for `node-v115`, we target **Node.js 22** (`node-v127`) in pkg instead. Prebuilts for all four platforms are available on the better-sqlite3 GitHub releases:

- `better-sqlite3-v{VERSION}-node-v127-linux-x64.tar.gz`
- `better-sqlite3-v{VERSION}-node-v127-darwin-x64.tar.gz`
- `better-sqlite3-v{VERSION}-node-v127-darwin-arm64.tar.gz`
- `better-sqlite3-v{VERSION}-node-v127-win32-x64.tar.gz`

The build script downloads each prebuilt, extracts the `.node` file, places it at `node_modules/better-sqlite3/build/Release/better_sqlite3.node`, then runs pkg for that target. pkg embeds the `.node` file as an asset and extracts it to a temp directory at runtime. `node-gyp-build` (used internally by better-sqlite3) locates the extracted file automatically via pkg's path patching.

---

## Build Script Flow (`scripts/build.sh`)

```
1. Print header, check node/npm available
2. npm install --include=dev  (ensures esbuild and @yao-pkg/pkg are present)
3. rm -rf dist && mkdir dist
4. esbuild: bundle bot/index.js → dist/bundle.cjs
   - format: cjs  (ESM → CJS; pkg requires CJS input)
   - platform: node
   - bundle: true  (inlines telegraf, dotenv, src/*.js, bot/*.js)
   - external: better-sqlite3  (native addon — cannot bundle)
   - target: node22
5. For each of four targets, sequentially:
   a. Download better-sqlite3 prebuild (node-v127) for that platform via curl
   b. Extract better_sqlite3.node to node_modules/better-sqlite3/build/Release/
   c. Run pkg for that target
   Targets:
   - node22-linux-x64   → dist/wordly-linux-x64        (prebuild: linux-x64)
   - node22-macos-x64   → dist/wordly-macos-x64        (prebuild: darwin-x64)
   - node22-macos-arm64 → dist/wordly-macos-arm64      (prebuild: darwin-arm64)
   - node22-win-x64     → dist/wordly-win-x64.exe      (prebuild: win32-x64)
   - asset: node_modules/better-sqlite3/build/Release/better_sqlite3.node
6. Restore original compiled .node (from build/Release backup)
7. docker build → wordly:latest  (skipped silently if Docker not installed)
8. Print summary of dist/ contents and handover instructions
```

---

## esbuild Configuration

Inline in the build script (no separate config file needed):

```bash
npx esbuild bot/index.js \
  --bundle \
  --platform=node \
  --format=cjs \
  --target=node22 \
  --outfile=dist/bundle.cjs \
  --external:better-sqlite3
```

`dotenv` is bundled (it is pure JS and must run at startup). `better-sqlite3` is the only external.

---

## pkg Configuration

Added as a `"pkg"` key in `package.json`:

```json
"pkg": {
  "assets": [
    "node_modules/better-sqlite3/build/Release/better_sqlite3.node"
  ],
  "targets": [
    "node22-linux-x64",
    "node22-macos-x64",
    "node22-macos-arm64",
    "node22-win-x64"
  ]
}
```

---

## Dockerfile (Multi-Stage)

**Stage 1 — deps:** `node:20-alpine`, copies `package*.json`, runs `npm ci --omit=dev`. This produces a lean `node_modules` with only production deps.

**Stage 2 — runtime:** same base, copies `bot/`, `src/`, and the `node_modules/` from stage 1. Sets `NODE_ENV=production`. Entry point: `node bot/index.js`.

Recipient usage:
```bash
docker build -t wordly .
docker run --env-file .env wordly
```

Or with an explicit token:
```bash
docker run -e BOT_TOKEN=xxx -e DATABASE_PATH=/data/wordly.db \
  -v $(pwd)/data:/data wordly
```

---

## .dockerignore

```
node_modules
dist
.env
.git
tests
docs
scripts
```

---

## .env.example

```env
BOT_TOKEN=your_telegram_bot_token_here
DATABASE_PATH=./wordly.db
```

---

## Handover Output

After `./scripts/build.sh` completes:

```
dist/
  wordly-linux-x64        (~80MB)
  wordly-macos-x64        (~80MB)
  wordly-macos-arm64      (~80MB)
  wordly-win-x64.exe      (~80MB)

Dockerfile
.env.example
```

**Recipient instructions (binary):**
1. Copy the appropriate binary for their OS
2. Create a `.env` file next to it (copy from `.env.example`, fill in `BOT_TOKEN`)
3. Run it: `./wordly-linux-x64`

**Recipient instructions (Docker):**
1. Build: `docker build -t wordly .`
2. Create `.env` from `.env.example`
3. Run: `docker run --env-file .env wordly`

The SQLite database is created automatically on first run.

---

## Error Handling

- Build script exits on any error (`set -e`)
- If `node_modules/better-sqlite3/prebuilds` is missing (e.g., fresh clone without `npm install`), the script detects this and prints a clear message before running pkg
- Docker step is skipped (not failed) if Docker is not installed

---

## What Is NOT Included

- The frontend (`index.html`, `styles.css`, `src/app.js`) is not part of the bot binary
- Tests are not included
- No auto-update mechanism
- No Windows build of the build script itself (the `.sh` runs on macOS/Linux; Windows users would need WSL or Git Bash)
