import { existsSync, cpSync, readFileSync, writeFileSync, rmSync } from 'fs';
import { join, resolve } from 'path';
import { detectCCProject } from '../utils/detect';
import {
  BACKUP_SUFFIX,
  DEST_DIR,
  candidateEditorDirs,
  findEditorDir,
  installBridge,
  patchJade,
  uninstallBridge,
  unpatchJade,
} from '../utils/editor2x';
import { log } from '../utils/logger';

export interface InitOptions {
  force: boolean;
  /** 2.x only: explicit `static/preview-templates` folder of the editor. */
  editorPath?: string;
}

/** Where the built UI for each engine major lives (see root package.json `copy-template`). */
const TEMPLATES: Record<number, string> = {
  2: '2x',
  3: '3x',
};

function templateDirFor(major: number): string {
  const name = TEMPLATES[major];
  if (!name) {
    log.error(`暂不支持 Cocos Creator ${major}.x`);
    process.exit(1);
  }
  // Resolve template from within the cccdev package itself
  const dir = join(resolve(import.meta.dir, '../..'), 'template', name);
  if (!existsSync(dir)) {
    log.error('模板文件缺失，请重新安装 cccdev（或先运行 bun run build）');
    process.exit(1);
  }
  return dir;
}

export async function init(opts: InitOptions) {
  const project = detectCCProject();

  if (!project) {
    log.error('当前目录不是 Cocos Creator 项目');
    log.dim('  请在包含 assets/ 的项目根目录中运行此命令');
    process.exit(1);
  }

  log.info(
    `检测到 Cocos Creator ${project.engineMajor}.x 项目${project.version ? ` (${project.version})` : ''}`,
  );
  console.log();

  const templateDir = templateDirFor(project.engineMajor);

  if (project.engineMajor === 2) {
    installEditor2x(templateDir, project.version, opts);
    return;
  }

  const destDir = join(project.root, 'preview-template');
  if (existsSync(destDir) && !opts.force) {
    log.warn('preview-template/ 已存在，使用 --force 覆盖');
    process.exit(1);
  }

  log.step('安装模板...');
  cpSync(templateDir, destDir, { recursive: true });

  console.log();
  log.success('模板安装成功!');
  console.log();
  log.tree([
    'preview-template/',
    '  index.ejs',
    '  devtools/',
    '    assets/',
    '      index.js',
    '      style.css',
  ]);
  console.log();
  log.dim('  刷新浏览器预览即可使用 devtools。');
}

/** Resolve the editor's preview-templates folder for 2.x, or exit with a hint. */
function editorDirOrExit(version: string | undefined, explicit?: string): string {
  const dir = explicit ? resolve(explicit) : findEditorDir(version);
  if (!dir || !existsSync(join(dir, 'index.jade'))) {
    log.error('找不到 Cocos Creator 2.x 编辑器的 static/preview-templates 目录');
    log.dim('  请用 --editor-path 指定，例如（macOS）:');
    log.dim(
      '  /Applications/Cocos/Creator/2.4.15/CocosCreator.app/Contents/Resources/static/preview-templates',
    );
    log.dim('  Windows 例如:');
    log.dim(
      '  C:\\ProgramData\\cocos\\editors\\Creator\\2.4.15\\resources\\static\\preview-templates',
    );
    const tried = candidateEditorDirs(version);
    if (tried.length) log.dim(`  已尝试: ${tried.join(', ')}`);
    process.exit(1);
  }
  return dir;
}

/**
 * 2.x: machine-level install into the editor (applies to every 2.x project, nothing lands in git).
 * Idempotent: re-running refreshes the assets and leaves index.jade alone if already patched.
 */
function installEditor2x(templateDir: string, version: string | undefined, opts: InitOptions) {
  const dir = editorDirOrExit(version, opts.editorPath);
  const jade = join(dir, 'index.jade');
  const pkgRoot = resolve(import.meta.dir, '../..');

  const { out, changed } = patchJade(readFileSync(jade, 'utf8'));
  if (changed) {
    const backup = jade + BACKUP_SUFFIX;
    if (!existsSync(backup)) cpSync(jade, backup);
    writeFileSync(jade, out);
  }

  log.step('安装 devtools 资源...');
  const dest = join(dir, DEST_DIR);
  rmSync(dest, { recursive: true, force: true });
  cpSync(join(templateDir, 'devtools'), dest, { recursive: true });

  const bridge = installBridge(pkgRoot);

  console.log();
  log.success(`已安装到编辑器: ${dir}`);
  log.dim(
    changed
      ? `  index.jade 已修补（备份: index.jade${BACKUP_SUFFIX}）`
      : '  index.jade 已是修补状态，仅更新了资源',
  );
  if (bridge)
    log.dim(
      `  伴生扩展 (uuid → 路径 + 外部修改自动刷新/重载场景 + 构建体积报告): ${bridge}\n  需要重启 Cocos Creator 编辑器后生效；不装也能用，只是缺少上述编辑器增强能力。`,
    );
  log.dim('  这是编辑器级安装：对本机所有 2.x 项目生效，不进入 git。重新打开浏览器预览即可。');
}

/** 2.x only: remove the devtools from the editor and restore index.jade. */
export async function uninstall(opts: InitOptions) {
  const project = detectCCProject();
  if (!project || project.engineMajor !== 2) {
    log.error('uninstall 只用于 Cocos Creator 2.x 的编辑器级安装，请在 2.x 项目根目录运行');
    process.exit(1);
  }
  const dir = editorDirOrExit(project.version, opts.editorPath);
  const jade = join(dir, 'index.jade');
  const { out, changed } = unpatchJade(readFileSync(jade, 'utf8'));
  if (changed) writeFileSync(jade, out);
  rmSync(join(dir, DEST_DIR), { recursive: true, force: true });
  const hadBridge = uninstallBridge();
  log.success(
    `已从编辑器移除 devtools: ${dir}${hadBridge ? '（含伴生扩展，重启编辑器后生效）' : ''}`,
  );
}
