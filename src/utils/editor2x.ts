import { cpSync, existsSync, readdirSync, rmSync } from 'fs';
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

/** Candidate `preview-templates` folders for a given 2.x version (best effort, first existing wins). */
export function candidateEditorDirs(version?: string): string[] {
  const out: string[] = [];
  const macRoots = ['/Applications/Cocos/Creator', join(homedir(), 'Applications/Cocos/Creator')];
  const winRoots = ['C:\\CocosDashboard\\resources\\.editors\\Creator', 'D:\\CocosDashboard\\resources\\.editors\\Creator'];

  for (const r of macRoots) {
    for (const ver of versionsIn(r, version)) {
      out.push(join(r, ver, 'CocosCreator.app/Contents/Resources/static/preview-templates'));
    }
  }
  for (const r of winRoots) {
    for (const ver of versionsIn(r, version)) {
      out.push(join(r, ver, 'resources/static/preview-templates'));
    }
  }
  return out;
}

function versionsIn(root: string, wanted?: string): string[] {
  if (!existsSync(root)) return [];
  const all = readdirSync(root).filter((d) => /^2\./.test(d));
  if (wanted && all.includes(wanted)) return [wanted];
  return all.sort().reverse(); // newest first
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
