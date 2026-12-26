#!/usr/bin/env node
// Checks that everything vision-object needs is installed. Exit code 0: ready. 3: something is missing; the
// output then says what, and how to install it.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import { pathToFileURL } from 'node:url';

const NODE_MAJOR = 20;
const TOOLS = {
  usdchecker: 'validates the USDZ file against the rules of Apple devices',
  usdrecord: 'renders the preview pictures',
  usdcat: 'stores the scene in the compact binary format',
};
const windows = process.platform === 'win32';

export function findTool(name, path = process.env.PATH ?? '') {
  for (const dir of path.split(delimiter)) for (const ext of windows ? ['.exe', '.cmd', '.bat'] : ['']) {
    if (dir && existsSync(join(dir, name + ext))) return join(dir, name + ext);
  }
  return null;
}

/** Runs a USD tool. On Windows they are batch files, which need a shell and quoted arguments. */
export function runTool(name, args, options = {}) {
  const file = findTool(name) ?? name;
  const r = windows
    ? spawnSync(`"${file}"`, args.map((a) => `"${a}"`), { encoding: 'utf8', shell: true, ...options })
    : spawnSync(file, args, { encoding: 'utf8', ...options });
  return { ok: r.status === 0, output: `${r.stdout ?? ''}${r.stderr ?? ''}${r.error ? r.error.message : ''}`.trim() };
}

function distribution() {
  try { return readFileSync('/etc/os-release', 'utf8').match(/^ID(_LIKE)?=.*$/gm)?.join(' ').toLowerCase() ?? ''; } catch { return ''; }
}

export function installHelp(platform = process.platform, distro = distribution()) {
  const nvidia = (script, path) => [
    '1. Download the prebuilt OpenUSD binaries (x86_64) from https://developer.nvidia.com/usd and unpack them.',
    `2. Put the unpacked "${script}" folder on the PATH, for example:`,
    `   ${path}`,
  ];
  const lines = platform === 'darwin'
    ? ['The tools are part of current macOS versions, in /usr/bin.',
      '1. Check that /usr/bin is on the PATH:  ls /usr/bin/usd*',
      '2. If they are not there, update macOS: System Settings > General > Software Update.']
    : platform === 'win32'
      ? nvidia('scripts', 'setx PATH "%PATH%;C:\\usd_root\\scripts"   (then open a new terminal)')
      : /arch/.test(distro) ? ['sudo pacman -S usd']
        : /fedora/.test(distro) && !/rhel|centos/.test(distro) ? ['sudo dnf install usd']
          : nvidia('scripts', 'export PATH="$HOME/usd_root/scripts:$PATH"');
  return [...lines, 'Note: "pip install usd-core" is not enough. It does not contain these tools.'];
}

/** Returns the problems as printable text, or null if everything is there. */
export function missingTools() {
  const out = [];
  if (Number(process.versions.node.split('.')[0]) < NODE_MAJOR) {
    out.push(`Node.js ${NODE_MAJOR} or later is needed, this is ${process.version}.`, 'Install it from https://nodejs.org or with your version manager, for example: nvm install --lts', '');
  }
  const bad = Object.entries(TOOLS).flatMap(([name, purpose]) => {
    if (!findTool(name)) return [`- ${name}: not found. It ${purpose}.`];
    return runTool(name, ['--help']).ok ? [] : [`- ${name}: found at ${findTool(name)}, but it does not start. It ${purpose}.`];
  });
  if (bad.length) out.push('Missing OpenUSD command line tools:', ...bad, '', 'How to install them:', ...installHelp());
  return out.length ? out.join('\n').trim() : null;
}

/** Ends the process with exit code 3 if something is missing. */
export function requireTools() {
  const problem = missingTools();
  if (!problem) return;
  console.error(`TOOLS MISSING - nothing was built.\n\n${problem}`);
  process.exit(3);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  requireTools();
  console.log(`Ready: Node.js ${process.version}, ${Object.keys(TOOLS).map((t) => findTool(t)).join(', ')}`);
}
