/**
 * Find what to run for a command on Windows, so it can be launched without a shell.
 *
 * `npx` and globally installed CLIs are usually `.cmd` shims there, which `execFile` cannot start
 * (spawn ENOENT/EINVAL). Instead of handing a command line to `cmd.exe`, this works out which
 * program the shim would run, normally a Node script, and returns it with an argument array, so no
 * path or argument is ever parsed by a shell.
 */
import { existsSync, readFileSync } from "fs";
import { win32 } from "path";

type WindowsCommand = { file: string; args: string[] };

const EXTENSIONS = [".exe", ".cmd", ".bat"];

// A bare name is looked up on the search path only, never in the current directory
function findFile(command: string, searchPath: string): string | undefined {
  const directories = /[\\/]/.test(command) ? [""] : searchPath.split(win32.delimiter).filter(Boolean);
  const names = EXTENSIONS.includes(win32.extname(command).toLowerCase())
    ? [command]
    : EXTENSIONS.map((extension) => `${command}${extension}`);

  return directories
    .flatMap((directory) => names.map((name) => (directory ? win32.join(directory.replace(/"/g, ""), name) : name)))
    .find((file) => existsSync(file));
}

/** The program a `.cmd` shim runs, if it can be told from where it sits or what it says. */
function findShimTarget(shim: string): string | undefined {
  const directory = win32.dirname(shim);
  const name = win32.basename(shim, win32.extname(shim)).toLowerCase();

  // The npx and npm shims that ship with Node keep their scripts next to them
  if (name === "npx" || name === "npm") {
    const script = win32.join(directory, "node_modules", "npm", "bin", `${name}-cli.js`);
    if (existsSync(script)) return script;
  }

  // Shims written by npm and pnpm for global installs end with `"%dp0%\path\to\script" %*`
  const relative = readFileSync(shim, "utf8").match(/"%(?:~dp0|dp0%)\\?([^"%]+)"[ \t]+%\*/)?.[1];
  const target = relative && win32.join(directory, relative);

  return target && existsSync(target) ? target : undefined;
}

export function resolveWindowsCommand(command: string, args: string[], searchPath: string): WindowsCommand {
  const found = findFile(command, searchPath);
  if (!found) {
    throw new Error(`Could not find "${command}". Check that it is installed, or set Custom npx Path in preferences.`);
  }
  if (win32.extname(found).toLowerCase() === ".exe") return { file: found, args };

  const target = findShimTarget(found);
  if (!target) {
    throw new Error(
      `Could not work out what "${found}" runs. Set Custom npx Path in preferences to the npx.cmd of a Node.js installation.`,
    );
  }
  if (win32.extname(target).toLowerCase() === ".exe") return { file: target, args };

  const node =
    findFile(win32.join(win32.dirname(found), "node.exe"), searchPath) ??
    findFile("node.exe", searchPath) ??
    process.execPath;

  return { file: node, args: [target, ...args] };
}
