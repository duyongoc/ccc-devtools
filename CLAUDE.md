# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

`cccdev` is a CLI tool + embedded devtools panel for Cocos Creator browser preview debugging. The root package is published to npm as `cccdev`. The devtools UI (Preact IIFE) lives in `packages/cccdev-ui/` as a private build-only package. It supports Cocos Creator **2.x and 3.x** from ONE bundle: all engine-specific code sits behind an adapter (`src/adapter/{2x,3x}`), picked at runtime from `cc.ENGINE_VERSION`. Its output is copied into `template/3x/` (index.ejs + devtools) and `template/2x/` (devtools only) at build time and shipped inside the CLI package.

## Commands

```bash
# Install template dependencies (required before first build)
cd packages/cccdev-ui && bun install   # (npm install --no-package-lock also works)

# Build template and copy to template/3x/
bun run build

# Type-check CLI code (root tsconfig, excludes packages/)
bun run type-check

# Lint / format
bun run lint          # oxlint
bun run lint:fix      # oxlint --fix
bun run fmt           # oxfmt
bun run fmt:check     # oxfmt --check

# Test CLI locally
bun run bin/cccdev.ts --help
bun run bin/cccdev.ts init          # run inside a Cocos Creator project dir

# Publish
bun run build && npm publish
```

## Architecture

### Two-part structure

1. **CLI** (root `bin/` + `src/`) — published as `cccdev` on npm. Zero runtime deps. Runs TS directly via `#!/usr/bin/env bun`. Uses `util.parseArgs` for command routing.

2. **Template UI** (`packages/cccdev-ui/`) — private Preact app built as IIFE via Vite. Output goes to `template/devtools/assets/{index.js,style.css}`. Injected into Cocos Creator's preview page via `template/index.ejs`.

### Build flow

`bun run build` → builds the UI (tsc + vite) → `copy-template` copies `packages/cccdev-ui/template/*` → `template/3x/` and the `devtools/` bundle → `template/2x/`. The `template/` dir is gitignored but included in `"files"` for npm publish.

### CLI (`src/`)

- `cli.ts` — parseArgs router, dispatches `init` command
- `commands/init.ts` — detects CC project via `detect.ts`, resolves template from own package dir (`import.meta.dir`). **3.x**: copies into the project's `preview-template/`. **2.x**: machine-level install into the editor's `static/preview-templates` (patches `index.jade`, copies assets to `ccc-devtools/`; idempotent). `uninstall` (2.x) reverts it.
- `utils/detect.ts` — 2.x = root `project.json` with `version` 2.x.y (2.x also has `settings/`, so it is checked first); 3.x = `package.json` with a `creator` section
- `utils/editor2x.ts` — locate the 2.x editor folder (`--editor-path`, else scan installs: macOS `/Applications/Cocos/Creator/<v>` + standalone `/Applications/CocosCreator*.app`; Windows `<drive>\CocosDashboard*\resources\.editors\Creator\<v>`, `<drive>\ProgramData\cocos\editors\Creator\<v>`, standalone `<drive>\[Program Files\]CocosCreator*`; each install identified by `<Resources>/engine/package.json` version, exact match first, then newest 2.x), `patchJade` / `unpatchJade`
- `utils/logger.ts` — ANSI-colored console output

### Devtools UI (`packages/cccdev-ui/src/`)

- **State**: `@preact/signals` — all state is top-level exported signals in `store.ts`. No Redux/Context.
- **Engine adapters** (`adapter/`): the UI never touches `cc.*` directly, only `adapter/index.ts`. `types.ts` = the `EngineAdapter` contract (node id, children, components, node/component view models, highlight, capabilities); `2x/` and `3x/` implement it; `model.ts` = `createModel(specs, getTarget)` data-driven property schemas (add a row to `2x|3x/schemas.ts` to expose another component); `color.ts` shared color helpers. `adapter/index.ts` resolves lazily (safe before `cc` loads). To support a new engine version: add `adapter/<ver>/index.ts` + register in `resolve()`.
- **Highlight**: 2.x = persistent per-frame outline (`cc.Graphics` node `__ccc_highlight__`, `capabilities.persistentHighlight`); 3.x = one-shot 2s flash (persistent version not ported yet).
- **Components**: `App.tsx` (layout, resize, toggle) → `TreePanel` (node tree, search) + `PropPanel` → `ComponentPanel` → `PropItem` (number/string/bool/color editors). `ProfilerPanel` floats independently (reads `cc.profiler.stats`, 3.x toolbar only).
- **Styling**: Single `style.css` with CSS custom properties (dark theme, purple accent). Panel is `position: fixed` on right side with resizable width via CSS variable `--devtools-width`.

### 2.x extras

- **Sprite info rows** (`adapter/2x/assets.ts` + schemas): frame name, path, source texture size/ext, texture uuid, draw-vs-source scale (⚠ when blurry/oversized). Real source texture of a dynamic-atlas frame = `spriteFrame._original._texture`.
- **Reflection fallback** (`adapter/2x/reflect.ts`): components with no curated schema show their declared, inspector-visible props (`Ctor.__props__` + `cc.Class.attr(...).visible`). Object values are shown read-only via `describeValue` (PropItem).
- **Assets tab** (`components/AssetsPanel.tsx`, adapter `listAssets`): everything in `cc.assetManager.assets` — thumbnail, name, path, dims, estimated size (w*h*4), uuid copy. Optional per adapter.
- **Tree state persistence** (`persist.ts`): expansion + selection saved as NAME paths in localStorage, restored after reload / scene change.
- **Deselect**: click outside the panel, empty tree area, or Esc.
- **Canvas rect fix**: after the panel moves the canvas, `adapter.layoutChanged()` refreshes the engine's cached rect (touch coords, upstream #18).
- **Editor bridge** (`editor-extension/ccc-devtools-bridge/`): 2.x editor extension (main process + `scene-walker.js`) serving `GET http://127.0.0.1:7457/paths?uuids=a,b` → project paths via `Editor.assetdb.uuidToUrl`, `POST http://127.0.0.1:7457/reload` → refreshes AssetDB & reloads active scene/prefab, recursive `fs.watch` on `assets/` with targeted `Editor.assetdb.refresh` + active `.fire`/`.prefab` auto-reload (Unity-style dirty confirmation prompt if unsaved edits exist, ignoring Editor `scene:saved` & refresh cooldown), hotkey `CmdOrCtrl+Shift+R`, and `build-finished` hook (auto `chmod +x gradlew` on macOS/Linux Android builds + Top 10 largest built assets report). localhost-only (Host/Origin checked). Client = `adapter/bridge.ts` (batched, cached, silent when absent). Installed to `~/.CocosCreator/packages/` by `cccdev init` (needs an editor restart).
- **Testing without the editor**: drive Chrome headless (puppeteer-core + system Chrome) against the running preview (`http://localhost:7456`); note the game changes scenes on its own, so pick nodes that exist in persistent roots.

### Key patterns

- Panel open/close state persisted to `localStorage` (`cc_devtools_show`)
- Panel width persisted to `localStorage` (`cc_devtools_width`)
- **Clear storage** button (tab bar, upstream #26): confirm → removes every localStorage key except `cc_devtools_*` (game saves/flags) → reload. Any new devtools key must use the `cc_devtools_` prefix to survive it.
- Tree data rebuilt every frame via `requestAnimationFrame` loop
- Property inputs are uncontrolled with ref-based external sync (only syncs when not focused, to avoid disrupting user input)
- During drag-resize, `pointer-events: none` is set on `#content` to prevent canvas from swallowing mouse events

## Conventions

- Formatter: oxfmt with single quotes (`.oxfmtrc.json`)
- Linter: oxlint
- Template package has its own `tsconfig.json` extending root, adding `jsx: react-jsx` + `jsxImportSource: preact`
- Root tsconfig excludes `packages/` — CLI and template type-check independently
