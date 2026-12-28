import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { isYouTube } from "./detect.js";
import { formatClock } from "./format.js";
import type { LibraryItem } from "./library.js";

// Opening a file or a link at a moment. A file goes to a player that can be told where to start; without one to a page
// in the browser, which plays the common formats itself.

type Player = {
  name: string;
  files: (env: NodeJS.ProcessEnv) => string[];
  args: (file: string, s: number) => string[];
};

const programFiles = (env: NodeJS.ProcessEnv) =>
  [env.ProgramFiles, env["ProgramFiles(x86)"]].filter((folder) => folder !== undefined);
const inProgramFiles =
  (...rest: string[][]) =>
  (env: NodeJS.ProcessEnv) =>
    programFiles(env).flatMap((folder) => rest.map((parts) => path.win32.join(folder, ...parts)));

const vlcArgs = (file: string, s: number) => [file, `:start-time=${s}`];
const mpvArgs = (file: string, s: number) => [`--start=${s}`, file];

const PLAYERS: Partial<Record<NodeJS.Platform, Player[]>> = {
  win32: [
    { name: "VLC", files: inProgramFiles(["VideoLAN", "VLC", "vlc.exe"]), args: vlcArgs },
    {
      name: "mpv",
      files: (env) => [
        ...inProgramFiles(["mpv", "mpv.exe"], ["MPV Player", "mpv.exe"])(env),
        ...(env.USERPROFILE ? [path.win32.join(env.USERPROFILE, "scoop", "apps", "mpv", "current", "mpv.exe")] : []),
      ],
      args: mpvArgs,
    },
    {
      name: "MPC-HC",
      files: inProgramFiles(
        ["MPC-HC", "mpc-hc64.exe"],
        ["MPC-BE x64", "mpc-be64.exe"],
        ["K-Lite Codec Pack", "MPC-HC64", "mpc-hc64.exe"],
      ),
      args: (file, s) => [file, "/start", String(s * 1_000)],
    },
    {
      name: "PotPlayer",
      files: inProgramFiles(["DAUM", "PotPlayer", "PotPlayerMini64.exe"]),
      args: (file, s) => [file, `/seek=${new Date(s * 1_000).toISOString().slice(11, 19)}`],
    },
  ],
  darwin: [
    {
      name: "IINA",
      files: () => ["/Applications/IINA.app/Contents/MacOS/iina-cli"],
      args: (file, s) => [`--mpv-start=${s}`, file],
    },
    { name: "VLC", files: () => ["/Applications/VLC.app/Contents/MacOS/VLC"], args: vlcArgs },
    { name: "mpv", files: () => ["/opt/homebrew/bin/mpv", "/usr/local/bin/mpv"], args: mpvArgs },
  ],
};

/** The player to start for a file, and with what; undefined when none of the known ones is installed. */
export function playerCommand(
  file: string,
  seconds: number,
  o: { platform?: NodeJS.Platform; env?: NodeJS.ProcessEnv; exists?: (file: string) => boolean } = {},
): { name: string; file: string; args: string[] } | undefined {
  const { platform = process.platform, env = process.env, exists = fs.existsSync } = o;
  const start = Math.max(0, Math.floor(seconds));
  for (const player of PLAYERS[platform] ?? []) {
    const found = player.files(env).find(exists);
    if (found) return { name: player.name, file: found, args: player.args(file, start) };
  }
  return undefined;
}

const escapeHtml = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** A page that plays the file from a moment, for a computer without a player that can. */
export function playerPage(file: string, seconds: number, title: string): string {
  const source = escapeHtml(`${pathToFileURL(file).href}#t=${Math.max(0, Math.floor(seconds))}`);
  const tag = /\.(mp3|m4a|m4b|aac|opus|ogg|oga|flac|wav)$/i.test(file) ? "audio" : "video";
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title>
<style>body{margin:0;min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;background:#111;color:#ddd;font:15px system-ui}video{max-width:100vw;max-height:92vh}audio{width:min(40rem,90vw)}p{margin:.6rem}</style>
</head><body><${tag} src="${source}" controls autoplay></${tag}><p>${escapeHtml(title)}</p></body></html>
`;
}

/** Start the player and let it go. Rejects when it can't be started. */
export async function startPlayer(command: { file: string; args: string[] }): Promise<void> {
  const child = spawn(command.file, command.args, { detached: true, stdio: "ignore" });
  await new Promise<void>((resolve, reject) => {
    child.once("spawn", resolve);
    child.once("error", reject);
  });
  child.unref();
}

/** A link that opens the video at a moment; undefined where the site has none. */
export function momentUrl(url: string | undefined, seconds: number): string | undefined {
  if (!url) return undefined;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return undefined;
  }
  const s = Math.max(0, Math.floor(seconds));
  if (isYouTube(url)) {
    parsed.searchParams.set("t", `${s}s`);
    return parsed.href;
  }
  if (/(^|\.)vimeo\.com$/.test(parsed.hostname)) {
    parsed.hash = `t=${s}s`;
    return parsed.href;
  }
  return undefined;
}

/** The video at an item's link, at the moment its file has at `seconds`; undefined where the two can't be matched. */
export function itemMomentUrl(item: Pick<LibraryItem, "url" | "clip" | "cut">, seconds: number): string | undefined {
  return item.cut ? undefined : momentUrl(item.url, seconds + (item.clip?.start ?? 0));
}

export const momentTime = (seconds: number) => formatClock(Math.max(0, Math.floor(seconds)));
