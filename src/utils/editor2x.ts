import { cpSync, existsSync, readFileSync, readdirSync, rmSync } from 'fs';
import { join } from 'path';
import { homedir } from 'os';

/**
 * Cocos Creator 2.x has no per-project hook that is safe to rely on for the stock preview, so the
 * devtools are installed into the editor's `static/preview-templates` folder (machine-level, not in
 * the project / git). These helpers locate that folder and patch `index.jade`.
 */

/** Folder inside preview-templates that receives the built devtools assets. */
export const DEST_DIR = 'ccc-devtools';
export const ROOT_LINE = 'div#cc-devtools-root';
const ASSET_BASE = `app/editor/static/preview-templates/${DEST_DIR}/assets`;
export const BACKUP_SUFFIX = '.cccdev-backup';

const subdirs = (dir: string, re?: RegExp): string[] => {
  try {
    return readdirSync(dir, { withFileTypes: true })
      .filter((d) => d.isDirectory() && (!re || re.test(d.name)))
      .map((d) => join(dir, d.name));
  } catch {
    return [];
  }
};

/**
 * Every place a 2.x editor's `Resources` folder may live (Dashboard-managed and standalone installs).
 * Windows: Dashboard 1.x keeps editors in `<CocosDashboard_x>\resources\.editors\Creator\<ver>`,
 * Dashboard 2.x in `C:\ProgramData\cocos\editors\Creator\<ver>`, the standalone installer in
 * `<drive>\CocosCreator*` or `Program Files\CocosCreator*` (upstream issue #44). A custom install
 * folder set in the Dashboard cannot be guessed: use `--editor-path`.
 */
export function editorResourceDirs(platform: string = process.platform, winDrives?: string[]): string[] {
  const out: string[] = [];
  if (platform === 'win32') {
    const drives = winDrives ?? 'CDEFG'.split('').map((d) => `${d}:\\`).filter((d) => existsSync(d));
    for (const drive of drives) {
      for (const dash of subdirs(drive, /^CocosDashboard/i)) {
        for (const ed of subdirs(join(dash, 'resources', '.editors', 'Creator'))) out.push(join(ed, 'resources'));
      }
      for (const ed of subdirs(join(drive, 'ProgramData', 'cocos', 'editors', 'Creator'))) out.push(join(ed, 'resources'));
      for (const base of [drive, join(drive, 'Program Files'), join(drive, 'Program Files (x86)')]) {
        for (const ed of subdirs(base, /^CocosCreator/i)) out.push(join(ed, 'resources'));
      }
    }
  } else {
    for (const root of ['/Applications/Cocos/Creator', join(homedir(), 'Applications/Cocos/Creator')]) {
      for (const ed of subdirs(root)) out.push(join(ed, 'CocosCreator.app/Contents/Resources'));
    }
    // standalone installs: /Applications/CocosCreator.app, /Applications/CocosCreator_2.4.15.app, ...
    for (const app of subdirs('/Applications', /^CocosCreator.*\.app$/i)) out.push(join(app, 'Contents/Resources'));
  }
  return out;
}

/** Engine version bundled with an editor install (`<Resources>/engine/package.json`), if readable. */
function editorEngineVersion(resourcesDir: string): string | null {
  try {
    return String(JSON.parse(readFileSync(join(resourcesDir, 'engine', 'package.json'), 'utf8')).version);
  } catch {
    return null;
  }
}

const cmpVersionDesc = (a: string, b: string) => b.localeCompare(a, undefined, { numeric: true });

/**
 * Candidate `preview-templates` folders of installed 2.x editors: the exact `version` first, then the
 * other 2.x installs newest first (first one with an index.jade wins).
 */
export function candidateEditorDirs(version?: string, resourceDirs: string[] = editorResourceDirs()): string[] {
  const found = resourceDirs
    .map((res) => ({ res, ver: editorEngineVersion(res) }))
    .filter((e): e is { res: string; ver: string } => !!e.ver && /^2\./.test(e.ver))
    .sort((a, b) => (a.ver === version ? -1 : b.ver === version ? 1 : cmpVersionDesc(a.ver, b.ver)));
  return [...new Set(found.map((e) => join(e.res, 'static', 'preview-templates')))];
}

export function findEditorDir(version?: string): string | null {
  return candidateEditorDirs(version).find((d) => existsSync(join(d, 'index.jade'))) ?? null;
}

export interface PatchResult {
  out: string;
  changed: boolean;
}

/** Add the devtools mount point + stylesheet + script to the stock 2.x preview `index.jade`. */
export function patchJade(src: string): PatchResult {
  if (src.includes('cc-devtools-root') && src.includes(`${DEST_DIR}/assets/index.js`)) {
    return { out: src, changed: false };
  }
  const eol = src.includes('\r\n') ? '\r\n' : '\n';
  const lines = src.split(/\r?\n/);

  const rec = lines.findIndex((l) => /^\s*div#recompiling\s*$/.test(l));
  if (rec === -1) throw new Error('index.jade: could not find the "div#recompiling" anchor');
  const indent = lines[rec].match(/^\s*/)![0];

  // Skip the (more indented) children of div#recompiling to land right after the block.
  let at = rec + 1;
  while (at < lines.length && lines[at].trim() !== '' && lines[at].match(/^\s*/)![0].length > indent.length) at++;

  if (!src.includes('cc-devtools-root')) lines.splice(at, 0, `${indent}${ROOT_LINE}`);

  while (lines.length && lines[lines.length - 1].trim() === '') lines.pop();
  lines.push(
    '',
    `${indent}link(rel='stylesheet' href='${ASSET_BASE}/style.css')`,
    `${indent}script(type='text/javascript' charset='utf-8' src='${ASSET_BASE}/index.js')`,
    '',
  );
  return { out: lines.join(eol), changed: true };
}

/** Inverse of patchJade (used by `uninstall`). */
export function unpatchJade(src: string): PatchResult {
  const eol = src.includes('\r\n') ? '\r\n' : '\n';
  const lines = src.split(/\r?\n/);
  const kept = lines.filter(
    (l) => l.trim() !== ROOT_LINE && !l.includes(`${DEST_DIR}/assets/`),
  );
  while (kept.length && kept[kept.length - 1].trim() === '') kept.pop();
  return { out: kept.join(eol) + eol, changed: kept.length + 1 !== lines.length };
}

/** Name of the companion editor extension (uuid -> project path for the preview). */
export const BRIDGE_NAME = 'ccc-devtools-bridge';

/** User-level extension folder of Cocos Creator 2.x (same on macOS and Windows). */
export const userPackagesDir = (): string => join(homedir(), '.CocosCreator', 'packages');

/** Copy the bridge extension into the user's packages folder. Returns the destination. */
export function installBridge(pkgRoot: string): string | null {
  const src = join(pkgRoot, 'editor-extension', BRIDGE_NAME);
  if (!existsSync(src)) return null;
  const dest = join(userPackagesDir(), BRIDGE_NAME);
  rmSync(dest, { recursive: true, force: true });
  cpSync(src, dest, { recursive: true });
  return dest;
}

export function uninstallBridge(): boolean {
  const dest = join(userPackagesDir(), BRIDGE_NAME);
  const had = existsSync(dest);
  rmSync(dest, { recursive: true, force: true });
  return had;
}
