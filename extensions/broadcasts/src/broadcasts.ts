import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execute = promisify(execFile);

// Pass station names as arguments, never as executable script text.
async function run(expression: string, ...args: string[]) {
  const script = `function run(argv) {
    const app = Application("Broadcasts");
    return JSON.stringify(${expression});
  }`;
  const { stdout } = await execute("/usr/bin/osascript", ["-l", "JavaScript", "-e", script, ...args], {
    timeout: 15000,
  });
  return JSON.parse(stdout);
}

export type Status = { station: string; playing: boolean };
const status = 'station: app.currentStation() || "", playing: app.playing()';

export function getLibrary(): Promise<Status & { stations: string[] }> {
  return run(`{ stations: app.stations() || [], ${status} }`);
}

export function play(name: string) {
  return run("(app.play(argv[0]), true)", name);
}

export function toggle() {
  return run("(app.playpause(), true)");
}

export async function setVolume(input: string) {
  const value = String(input ?? "")
    .trim()
    .replace(/\s*%$/, "");
  if (!/^\d{1,3}$/.test(value) || Number(value) > 100) {
    throw new Error("Enter a whole number from 0 to 100");
  }
  const script = `on run argv
    set level to (item 1 of argv) as integer
    tell application "Broadcasts"
      set sound volume to level
      return sound volume
    end tell
  end run`;
  const { stdout } = await execute("/usr/bin/osascript", ["-e", script, value], { timeout: 15000 });
  return stdout.trim();
}
