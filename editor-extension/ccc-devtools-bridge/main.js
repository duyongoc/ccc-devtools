'use strict';
/**
 * ccc-devtools-bridge — Cocos Creator 2.x editor extension (main process).
 *
 * The browser preview only knows asset uuids; the original `db://assets/...` path lives in the
 * editor's asset database. This extension answers `uuid -> path` over a tiny HTTP server so the
 * ccc-devtools panel can show real file paths.
 *
 *   GET http://127.0.0.1:7457/ping
 *   GET http://127.0.0.1:7457/paths?uuids=<uuid>,<uuid>,...   -> { "<uuid>": "assets/a/b.png" | "" }
 *
 * Security: listens on 127.0.0.1 only, rejects non-localhost Host headers (DNS rebinding) and
 * non-localhost Origins, and only ever returns asset paths (read-only, no file contents).
 */
const http = require('http');

const PORT = 7457;
const MAX_UUIDS = 1000;
const LOCAL_HOST = /^(localhost|127\.0\.0\.1)(:\d+)?$/i;
const LOCAL_ORIGIN = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i;
// A path segment with one of these extensions is an asset FILE; anything after it is a sub-asset
// (e.g. db://assets/ui/unit.png/unit is the spriteFrame inside unit.png).
const FILE_EXT = /\.(png|jpe?g|webp|bmp|tga|gif|pvr|etc|plist|json|txt|mp3|wav|ogg|m4a|fnt|ttf|prefab|fire|scene|anim|atlas|pac|skel|js|ts|mtl|effect|tmx|tsx|proto|bin)$/i;

let server = null;

function log(...a) {
  try {
    Editor.log('[ccc-devtools-bridge]', ...a);
  } catch (e) {
    console.log('[ccc-devtools-bridge]', ...a);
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
  } catch (e) {
    return '';
  }
}

function handle(req, res) {
  const origin = req.headers.origin;
  const host = req.headers.host || '';
  if (!LOCAL_HOST.test(host) || (origin && !LOCAL_ORIGIN.test(origin))) {
    res.writeHead(403);
    return res.end();
  }
  const headers = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };
  if (origin) headers['Access-Control-Allow-Origin'] = origin;
  if (req.method === 'OPTIONS') {
    headers['Access-Control-Allow-Methods'] = 'GET';
    res.writeHead(204, headers);
    return res.end();
  }
  if (req.method !== 'GET') {
    res.writeHead(405, headers);
    return res.end('{}');
  }

  let u;
  try {
    u = new URL(req.url, 'http://localhost');
  } catch (e) {
    res.writeHead(400, headers);
    return res.end('{}');
  }

  if (u.pathname === '/ping') {
    res.writeHead(200, headers);
    return res.end(JSON.stringify({ ok: true, name: 'ccc-devtools-bridge', version: 1 }));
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
  } catch (e) {}
  server = null;
}

module.exports = {
  load() {
    start();
  },
  unload() {
    stop();
  },
  // exported for tests
  _urlToPath: urlToPath,
};
