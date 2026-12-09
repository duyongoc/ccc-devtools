import { existsSync, readFileSync } from 'fs';
import { join, resolve } from 'path';

export interface CCProject {
  root: string;
  engineMajor: number;
  /** Full version string when the project file states one (e.g. "2.4.15"). */
  version?: string;
}

function readJson(file: string): any | null {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

export function detectCCProject(cwd: string = process.cwd()): CCProject | null {
  const root = resolve(cwd);
  if (!existsSync(join(root, 'assets'))) return null;

  // CC 2.x: root project.json with "version": "2.x.y" (2.x also has settings/, so check this first)
  const projectJson = readJson(join(root, 'project.json'));
  const v2 = String(projectJson?.version ?? '');
  if (/^2\./.test(v2)) return { root, engineMajor: 2, version: v2 };

  // CC 3.x: package.json with a "creator" section
  const pkgJson = readJson(join(root, 'package.json'));
  if (pkgJson?.creator) {
    const version = pkgJson.creator.version as string | undefined;
    return { root, engineMajor: 3, version };
  }

  // Legacy fallback for 3.x projects without a creator section
  if (existsSync(join(root, 'settings'))) return { root, engineMajor: 3 };

  return null;
}
