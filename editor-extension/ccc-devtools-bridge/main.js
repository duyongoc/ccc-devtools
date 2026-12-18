'use strict';
/**
 * ccc-devtools-bridge — Cocos Creator 2.x editor extension (main process).
 *
 * 1. Localhost HTTP bridge (127.0.0.1:7457):
 *      GET  /ping
 *      GET  /paths?uuids=<uuid>,<uuid>,...   -> { "<uuid>": "assets/a/b.png" | "" }
 *      POST /reload                          -> refreshes AssetDB & reloads active scene/prefab
 *
 * 2. External Asset & Scene/Prefab Auto-Reload:
 *    - Recursively watches `<project>/assets/` for external edits (ignoring Editor saves & our own
 *      refresh cycles to prevent loops).
 *    - Refreshes the narrowest changed `db://assets/...` folder so newly added textures, plists,
 *      anims, scripts, and metas are imported immediately.
 *    - If the currently open `.fire` scene (or `.prefab` in Prefab Edit Mode) changed externally,
 *      checks whether the Editor has unsaved edits (`dirty`):
 *        - clean -> reloads automatically from disk
 *        - dirty -> prompts "Reload from Disk / Keep Editor Changes" (Unity-style)
 *    - Also available via Extension -> CCC Devtools -> Refresh Assets & Reload Scene (CmdOrCtrl+Shift+R).
 *
 * 3. Post-Build Helper (`build-finished`):
 *    - Ensures `gradlew` has executable permission (`+x`) on macOS/Linux for Android builds.
 *    - Logs total `build/.../assets/` size and Top 10 largest built assets with resolved project paths.
 *
 * Security: listens on 127.0.0.1 only, rejects non-localhost Host headers (DNS rebinding) and
 * non-localhost Origins.
 */
const fs = require('fs');
const http = require('http');
const path = require('path');

const PORT = 7457;
const MAX_UUIDS = 1000;
const DEBOUNCE_MS = 600;
const EDITOR_SAVE_GRACE_MS = 2500;
const REFRESH_COOLDOWN_MS = 2000;
const LOCAL_HOST = /^(localhost|127\.0\.0\.1)(:\d+)?$/i;
const LOCAL_ORIGIN = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i;
// A path segment with one of these extensions is an asset FILE; anything after it is a sub-asset
// (e.g. db://assets/ui/unit.png/unit is the spriteFrame inside unit.png).
const FILE_EXT =
  /\.(png|jpe?g|webp|bmp|tga|gif|pvr|etc|plist|json|txt|mp3|wav|ogg|m4a|fnt|ttf|prefab|fire|scene|anim|atlas|pac|skel|js|ts|mtl|effect|tmx|tsx|proto|bin)$/i;
const IGNORED_NAME = /(^|[\\/])(\.DS_Store|Thumbs\.db|\.git|\.svn)(?:[\\/]|$)/i;

let server = null;
let assetsWatcher = null;
let debounceTimer = null;
let pendingPaths = new Set();
let autoReloadEnabled = true;
let lastEditorSaveTime = 0;
let lastRefreshFinishTime = 0;
let isBusy = false;

function log(...a) {
  try {
    Editor.log('[ccc-devtools-bridge]', ...a);
  } catch {
    console.log('[ccc-devtools-bridge]', ...a);
  }
}

function warn(...a) {
  try {
    Editor.warn('[ccc-devtools-bridge]', ...a);
  } catch {
    console.warn('[ccc-devtools-bridge]', ...a);
  }
}

/** db://assets/ui/unit.png/unit -> assets/ui/unit.png */
function urlToPath(url) {
  if (!url) return '';
  const rest = String(url).replace(/^db:\/\//, '');
  const parts = rest.split('/');
  for (let i = 0; i < parts.length - 1; i++) {
    if (FILE_EXT.test(parts[i])) return parts.slice(0, i + 1).join('/');
  }
  return rest;
}

function resolveUuid(uuid) {
  try {
    return urlToPath(Editor.assetdb.uuidToUrl(uuid));
  } catch {
    return '';
  }
}

/** Compute the narrowest common `db://assets/...` folder URL for a list of relative asset paths. */
function commonAssetDbUrl(relPaths) {
  const dirs = relPaths
    .map((rel) => {
      const clean = String(rel).replace(/\\/g, '/').replace(/^\/+/, '');
      const dir = path.posix.dirname(clean);
      return dir === '.' ? [] : dir.split('/').filter(Boolean);
    })
    .filter(Boolean);
  if (!dirs.length) return 'db://assets';

  let prefix = dirs[0];
  for (let i = 1; i < dirs.length && prefix.length > 0; i++) {
    const cur = dirs[i];
    let k = 0;
    while (k < prefix.length && k < cur.length && prefix[k] === cur[k]) k++;
    prefix = prefix.slice(0, k);
  }
  return prefix.length ? `db://assets/${prefix.join('/')}` : 'db://assets';
}

/** Walk up until an existing AssetDB folder URL is found (handles newly created or deleted folders). */
function resolveExistingDbUrl(dbUrl) {
  let cur = dbUrl || 'db://assets';
  try {
    while (
      cur &&
      cur !== 'db://assets' &&
      typeof Editor.assetdb.exists === 'function' &&
      !Editor.assetdb.exists(cur)
    ) {
      const idx = cur.lastIndexOf('/');
      cur = idx > 'db://assets'.length ? cur.slice(0, idx) : 'db://assets';
    }
  } catch {
    return 'db://assets';
  }
  return cur || 'db://assets';
}

function getCurrentSceneInfo(cb) {
  try {
    Editor.Scene.callSceneScript('ccc-devtools-bridge', 'get-current-scene-info', (err, info) => {
      if (err || !info) return cb(null);
      cb(info);
    });
  } catch {
    cb(null);
  }
}

function clearEditorDirty(cb) {
  try {
    Editor.Scene.callSceneScript('ccc-devtools-bridge', 'clear-dirty', () => cb());
  } catch {
    cb();
  }
}

function confirmReloadIfDirty(info, force) {
  if (force || !info || !info.dirty) return true;
  if (!Editor.Dialog || typeof Editor.Dialog.messageBox !== 'function') return true;
  const label = info.isPrefabMode ? 'Prefab' : 'Scene';
  const name = info.name || info.uuid || label;
  const res = Editor.Dialog.messageBox({
    type: 'warning',
    buttons: ['Reload from Disk', 'Keep Editor Changes'],
    defaultId: 1,
    cancelId: 1,
    title: `External ${label} Change`,
    message: `"${name}" was modified outside Cocos Creator.`,
    detail: 'You have unsaved changes in the Editor. Reloading will discard them.',
  });
  const choice =
    typeof res === 'number' ? res : res && typeof res.response === 'number' ? res.response : 1;
  return choice === 0;
}

function reopenActiveTarget(info) {
  if (!info) return false;
  if (info.isPrefabMode && info.prefabUuid) {
    log(`reloading prefab "${info.name || info.prefabUuid}" from disk...`);
    Editor.Ipc.sendToAll('scene:enter-prefab-edit-mode', info.prefabUuid);
    return true;
  }
  if (info.uuid) {
    log(`reloading scene "${info.name || info.uuid}" from disk...`);
    Editor.Ipc.sendToPanel('scene', 'scene:open-by-uuid', info.uuid);
    return true;
  }
  return false;
}

function refreshAndMaybeReload({
  dbUrl = 'db://assets',
  reason = '',
  reloadScene = true,
  force = false,
  done,
} = {}) {
  if (isBusy) {
    if (done) done({ ok: true, skipped: true, reason: 'busy' });
    return;
  }

  getCurrentSceneInfo((info) => {
    const targetDbUrl = resolveExistingDbUrl(dbUrl);
    isBusy = true;
    log(`refreshing ${targetDbUrl}${reason ? ` (${reason})` : ''}...`);

    Editor.assetdb.refresh(targetDbUrl, (err) => {
      if (err) warn('AssetDB refresh warning:', err);
      lastRefreshFinishTime = Date.now();

      if (!reloadScene || !info || (!info.uuid && !info.prefabUuid)) {
        isBusy = false;
        if (done) done({ ok: true, refreshed: targetDbUrl, reloaded: false });
        return;
      }

      if (!confirmReloadIfDirty(info, force)) {
        isBusy = false;
        log('kept unsaved Editor changes (reload skipped by user).');
        if (done) done({ ok: true, refreshed: targetDbUrl, reloaded: false, skipped: true });
        return;
      }

      // Brief delay so AssetDB finishes committing newly imported assets/metas before reopening
      setTimeout(() => {
        const doReopen = () => {
          const reloaded = reopenActiveTarget(info);
          setTimeout(() => {
            lastRefreshFinishTime = Date.now();
            isBusy = false;
          }, 800);
          if (done)
            done({ ok: true, refreshed: targetDbUrl, reloaded, target: info.name || info.uuid });
        };
        // Avoid Cocos popping up a second duplicate "Save changes?" prompt after user confirmed reload
        if (info.dirty) clearEditorDirty(doReopen);
        else doReopen();
      }, 200);
    });
  });
}

function processPendingExternalChanges() {
  const relList = Array.from(pendingPaths);
  pendingPaths.clear();
  if (!relList.length || !autoReloadEnabled) return;
  if (Date.now() - lastEditorSaveTime < EDITOR_SAVE_GRACE_MS) return;
  if (Date.now() - lastRefreshFinishTime < REFRESH_COOLDOWN_MS) return;

  const projectPath = Editor.Project && Editor.Project.path;
  if (!projectPath) return;
  const assetsDir = path.join(projectPath, 'assets');

  getCurrentSceneInfo((info) => {
    let shouldReloadActive = false;
    let triggerName = '';

    for (const rel of relList) {
      const lower = rel.toLowerCase();
      const fullPath = path.join(assetsDir, rel);
      if (lower.endsWith('.fire') && info && !info.isPrefabMode && info.uuid) {
        const changedUuid = Editor.assetdb.fspathToUuid(fullPath);
        if (changedUuid && changedUuid === info.uuid) {
          shouldReloadActive = true;
          triggerName = rel;
          break;
        }
      } else if (lower.endsWith('.prefab') && info && info.isPrefabMode && info.prefabUuid) {
        const changedUuid = Editor.assetdb.fspathToUuid(fullPath);
        if (changedUuid && changedUuid === info.prefabUuid) {
          shouldReloadActive = true;
          triggerName = rel;
          break;
        }
      }
    }

    // If the active scene/prefab changed, refresh whole db://assets (covers newly added folders too);
    // otherwise refresh only the narrowest changed directory for speed.
    const dbUrl = shouldReloadActive ? 'db://assets' : commonAssetDbUrl(relList);
    const reason = triggerName
      ? `external edit: ${triggerName}`
      : `external asset change (${relList.length} file${relList.length > 1 ? 's' : ''})`;
    refreshAndMaybeReload({ dbUrl, reason, reloadScene: shouldReloadActive, force: false });
  });
}

function startAssetsWatcher() {
  stopAssetsWatcher();
  const projectPath = Editor.Project && Editor.Project.path;
  if (!projectPath) return;

  const assetsDir = path.join(projectPath, 'assets');
  if (!fs.existsSync(assetsDir)) return;

  const onEvent = (baseRel) => (_eventType, filename) => {
    if (!autoReloadEnabled || !filename || isBusy) return;
    if (Date.now() - lastEditorSaveTime < EDITOR_SAVE_GRACE_MS) return;
    if (Date.now() - lastRefreshFinishTime < REFRESH_COOLDOWN_MS) return;

    const rel = baseRel ? path.join(baseRel, String(filename)) : String(filename);
    if (IGNORED_NAME.test(rel)) return;

    pendingPaths.add(rel);
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      debounceTimer = null;
      processPendingExternalChanges();
    }, DEBOUNCE_MS);
  };

  try {
    assetsWatcher = fs.watch(assetsDir, { recursive: true }, onEvent(''));
    log(`watching external asset & scene changes in ${assetsDir}`);
  } catch {
    // Fallback for platforms without recursive fs.watch (e.g. older Linux kernels)
    const sceneDir = path.join(assetsDir, 'scene');
    if (fs.existsSync(sceneDir)) {
      try {
        assetsWatcher = fs.watch(sceneDir, onEvent('scene'));
        log(`watching external .fire changes in ${sceneDir} (non-recursive fallback)`);
      } catch (e) {
        warn('failed to start scene watcher:', e);
      }
    }
  }
}

function stopAssetsWatcher() {
  pendingPaths.clear();
  if (debounceTimer) {
    clearTimeout(debounceTimer);
    debounceTimer = null;
  }
  if (assetsWatcher) {
    try {
      assetsWatcher.close();
    } catch {}
    assetsWatcher = null;
  }
}

function formatBytes(bytes) {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${bytes} B`;
}

function walkFiles(dir, out) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const ent of entries) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      walkFiles(full, out);
    } else if (ent.isFile()) {
      try {
        out.push({ full, name: ent.name, size: fs.statSync(full).size });
      } catch {}
    }
  }
}

function onBuildFinished(options, cb) {
  try {
    const dest = options && options.dest;
    const platform = String(
      (options && (options.actualPlatform || options.platform)) || '',
    ).toLowerCase();

    // 1. Fix missing +x permission on Android gradlew (prevents exit code 126 on macOS/Linux)
    if (
      dest &&
      process.platform !== 'win32' &&
      (platform === 'android' || platform === 'android-instant')
    ) {
      const gradlew = path.join(
        dest,
        'frameworks',
        'runtime-src',
        'proj.android-studio',
        'gradlew',
      );
      if (fs.existsSync(gradlew)) {
        const st = fs.statSync(gradlew);
        if ((st.mode & 0o100) === 0) {
          fs.chmodSync(gradlew, st.mode | 0o111);
          log('fixed +x executable permission on gradlew');
        }
      }
    }

    // 2. Log built assets total size & Top 10 largest files
    const builtAssetsDir = dest ? path.join(dest, 'assets') : '';
    if (builtAssetsDir && fs.existsSync(builtAssetsDir)) {
      const files = [];
      walkFiles(builtAssetsDir, files);
      const total = files.reduce((s, f) => s + f.size, 0);
      files.sort((a, b) => b.size - a.size);
      const top = files.slice(0, 10).map((f, i) => {
        const stem = f.name.split('.')[0];
        const resolved = /^[0-9a-f-]{36}$/i.test(stem) ? resolveUuid(stem) : '';
        const ext = path.extname(f.name);
        const label = resolved
          ? `${resolved} (${ext || 'file'})`
          : path.relative(builtAssetsDir, f.full);
        return `  ${String(i + 1).padStart(2, ' ')}. ${formatBytes(f.size).padStart(9, ' ')}  ${label}`;
      });
      log(
        `build [${platform || 'unknown'}] assets: ${formatBytes(total)} (${files.length} files)\nTop 10 largest built files:\n${top.join('\n')}`,
      );
    }
  } catch (e) {
    warn('post-build helper warning:', e && e.message ? e.message : e);
  } finally {
    if (cb) cb();
  }
}

function handle(req, res) {
  const origin = req.headers.origin;
  const host = req.headers.host || '';
  if (!LOCAL_HOST.test(host) || (origin && !LOCAL_ORIGIN.test(origin))) {
    res.writeHead(403);
    return res.end();
  }
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  };
  if (origin) headers['Access-Control-Allow-Origin'] = origin;
  if (req.method === 'OPTIONS') {
    headers['Access-Control-Allow-Methods'] = 'GET, POST';
    res.writeHead(204, headers);
    return res.end();
  }

  let u;
  try {
    u = new URL(req.url, 'http://localhost');
  } catch {
    res.writeHead(400, headers);
    return res.end('{}');
  }

  if (req.method === 'POST' && u.pathname === '/reload') {
    const force = u.searchParams.get('force') === '1';
    refreshAndMaybeReload({
      dbUrl: 'db://assets',
      reason: 'http /reload',
      reloadScene: true,
      force,
      done: (result) => {
        res.writeHead(200, headers);
        res.end(JSON.stringify(result));
      },
    });
    return;
  }

  if (req.method !== 'GET') {
    res.writeHead(405, headers);
    return res.end('{}');
  }

  if (u.pathname === '/ping') {
    res.writeHead(200, headers);
    return res.end(JSON.stringify({ ok: true, name: 'ccc-devtools-bridge', version: 3 }));
  }
  if (u.pathname === '/paths') {
    const uuids = (u.searchParams.get('uuids') || '')
      .split(',')
      .map((s) => s.trim())
      .filter((s) => /^[0-9a-zA-Z-]{8,64}$/.test(s))
      .slice(0, MAX_UUIDS);
    const out = {};
    for (const id of uuids) out[id] = resolveUuid(id);
    res.writeHead(200, headers);
    return res.end(JSON.stringify(out));
  }
  res.writeHead(404, headers);
  res.end('{}');
}

function start() {
  if (server) return;
  server = http.createServer(handle);
  server.on('error', (err) => {
    log('server error:', err && err.code === 'EADDRINUSE' ? `port ${PORT} already in use` : err);
    server = null;
  });
  server.listen(PORT, '127.0.0.1', () => log(`listening on http://127.0.0.1:${PORT}`));
}

function stop() {
  if (!server) return;
  try {
    server.close();
  } catch {}
  server = null;
}

module.exports = {
  load() {
    start();
    startAssetsWatcher();
    if (Editor.Builder && typeof Editor.Builder.on === 'function') {
      Editor.Builder.on('build-finished', onBuildFinished);
    }
  },
  unload() {
    if (Editor.Builder && typeof Editor.Builder.removeListener === 'function') {
      Editor.Builder.removeListener('build-finished', onBuildFinished);
    }
    stopAssetsWatcher();
    stop();
  },
  messages: {
    'scene:saved'() {
      lastEditorSaveTime = Date.now();
    },
    'refresh-and-reload'() {
      refreshAndMaybeReload({
        dbUrl: 'db://assets',
        reason: 'manual trigger',
        reloadScene: true,
        force: false,
      });
    },
    'toggle-auto-reload'() {
      autoReloadEnabled = !autoReloadEnabled;
      log(`auto reload: ${autoReloadEnabled ? 'ON' : 'OFF'}`);
    },
  },
  // exported for tests
  _urlToPath: urlToPath,
  _commonAssetDbUrl: commonAssetDbUrl,
};
