import { parseArgs } from 'util';
import { init, uninstall } from './commands/init';
import { log } from './utils/logger';

const pkg = require('../package.json');

function printHelp() {
  log.info(`cccdev v${pkg.version}`);
  console.log();
  console.log('Usage: cccdev <command> [options]');
  console.log();
  console.log('Commands:');
  console.log('  init          Install the devtools preview template (3.x: into the project;');
  console.log('                2.x: into the Cocos Creator editor, machine-level)');
  console.log('  uninstall     2.x only: remove the devtools from the editor');
  console.log();
  console.log('Options:');
  console.log('  --help, -h    Show this help message');
  console.log('  --version     Show version');
  console.log('  --force       Overwrite existing preview-template without prompting');
  console.log('  --editor-path <dir>  2.x: the editor static/preview-templates folder (auto-detected on macOS)');
}

export async function run() {
  const { values, positionals } = parseArgs({
    args: Bun.argv.slice(2),
    options: {
      help: { type: 'boolean', short: 'h', default: false },
      version: { type: 'boolean', default: false },
      force: { type: 'boolean', default: false },
      'editor-path': { type: 'string' },
    },
    allowPositionals: true,
    strict: false,
  });

  if (values.version) {
    console.log(pkg.version);
    return;
  }

  if (values.help || positionals.length === 0) {
    printHelp();
    return;
  }

  const command = positionals[0];

  switch (command) {
    case 'init':
      await init({ force: !!values.force, editorPath: values['editor-path'] as string | undefined });
      break;
    case 'uninstall':
      await uninstall({ force: !!values.force, editorPath: values['editor-path'] as string | undefined });
      break;
    default:
      log.error(`Unknown command: ${command}`);
      printHelp();
      process.exit(1);
  }
}
