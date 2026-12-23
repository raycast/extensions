import { runAppleScript } from "@raycast/utils";

// Pass station names as arguments, never as executable script text.
async function run(expression: string, ...args: string[]) {
  const script = `function run(argv) {
    const app = Application("Broadcasts");
    return JSON.stringify(${expression});
  }`;
  const stdout = await runAppleScript(script, args, {
    language: "JavaScript",
    humanReadableOutput: true,
    timeout: 15000,
  });
  return JSON.parse(stdout);
}

export type Status = { station: string; playing: boolean };
const status = 'station: app.currentStation() || "", playing: app.playing()';

export function getStatus(): Promise<Status> {
  // Background status checks must not reopen Broadcasts after the user quits it.
  return run(`app.running() ? { ${status} } : { station: "", playing: false }`);
}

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
  return runAppleScript(script, [value], { timeout: 15000 });
}
