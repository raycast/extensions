// Thin wrapper around the `setradio` CLI. No @raycast/api imports, so it runs under plain node too.
import { execFile, ExecFileException } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { Command, Results } from "./types";

export const INSTALL_HINT = "brew install --cask pascalwhoop/tap/setradio";

/** The CLI binary was not found. */
export class CliMissingError extends Error {
  constructor(public readonly tried: string[]) {
    super(`setradio CLI not found (looked in ${tried.join(", ")})`);
    this.name = "CliMissingError";
  }
}

/** Exit code 2: the app is not running and the CLI could not start it. */
export class NotRunningError extends Error {
  constructor() {
    super("SetRadio is not running");
    this.name = "NotRunningError";
  }
}

/** Exit code 1 or a bad reply: the app answered `{"ok": false, "error": ...}`. */
export class CommandError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CommandError";
  }
}

const expandHome = (p: string) => (p === "~" || p.startsWith("~/") ? join(homedir(), p.slice(1)) : p);

/** Raycast runs with a minimal PATH, so always resolve an absolute path. */
export function resolveCli(preferred?: string): string {
  const custom = preferred?.trim();
  const candidates = custom
    ? [expandHome(custom)]
    : ["/opt/homebrew/bin/setradio", "/usr/local/bin/setradio", join(homedir(), ".local/bin/setradio")];
  const found = candidates.find((p) => existsSync(p));
  if (!found) throw new CliMissingError(candidates);
  return found;
}

/** Commands that call YouTube and can take a minute. */
const SLOW: ReadonlySet<Command> = new Set<Command>(["next", "playnow", "seed", "search", "love", "why"]);

interface Envelope {
  ok: boolean;
  result?: unknown;
  error?: string;
}

function parseEnvelope(text: string): Envelope | undefined {
  try {
    const v: unknown = JSON.parse(text);
    if (v && typeof v === "object" && "ok" in v) return v as Envelope;
  } catch {
    // not JSON
  }
  return undefined;
}

export interface RunOptions {
  timeoutMs?: number;
  signal?: AbortSignal;
}

/** Runs `setradio <cmd> ...args --json` and returns the typed `result`. */
export function run<C extends Command>(
  cliPath: string,
  cmd: C,
  args: (string | number)[] = [],
  opts: RunOptions = {},
): Promise<Results[C]> {
  // The CLI auto-starts the app and retries for ~10 s before exiting 2, so fast commands still get 20 s.
  const timeout = opts.timeoutMs ?? (SLOW.has(cmd) ? 120_000 : 20_000);
  const argv = [cmd, ...args.map(String), "--json"];
  return new Promise((resolve, reject) => {
    execFile(
      cliPath,
      argv,
      { timeout, maxBuffer: 16 * 1024 * 1024, signal: opts.signal, env: { ...process.env, LANG: "en_US.UTF-8" } },
      (err: ExecFileException | null, stdout: string, stderr: string) => {
        if (err && err.code === 2) return reject(new NotRunningError());
        const env = parseEnvelope(stdout);
        if (env?.ok) return resolve(env.result as Results[C]);
        if (env && !env.ok) return reject(new CommandError(env.error ?? "unknown error"));
        if (err?.killed || err?.signal === "SIGTERM") {
          return reject(new CommandError(`setradio ${cmd} timed out after ${Math.round(timeout / 1000)} s`));
        }
        if (err?.code === "ENOENT") return reject(new CliMissingError([cliPath]));
        const msg = stderr.trim() || err?.message || "unreadable reply from setradio";
        reject(new CommandError(msg.replace(/^error:\s*/, "")));
      },
    );
  });
}

/** Accepts an 11-char id or a youtube.com / youtu.be / music.youtube.com URL. */
export function videoIdFrom(text: string): string | undefined {
  const s = text.trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(s)) return s;
  let url: URL;
  try {
    url = new URL(s);
  } catch {
    return undefined;
  }
  const host = url.hostname.replace(/^(www|m|music)\./, "");
  let id: string | null | undefined;
  if (host === "youtu.be") id = url.pathname.slice(1).split("/")[0];
  else if (host === "youtube.com" || host === "youtube-nocookie.com") {
    id = url.searchParams.get("v") ?? url.pathname.match(/^\/(?:live|shorts|embed|v)\/([^/?#]+)/)?.[1];
  }
  return id && /^[A-Za-z0-9_-]{11}$/.test(id) ? id : undefined;
}

/** Playlist URL (has `list=`, not a radio mix). */
export function isPlaylistUrl(text: string): boolean {
  try {
    const url = new URL(text.trim());
    const host = url.hostname.replace(/^(www|m|music)\./, "");
    const list = url.searchParams.get("list");
    return host === "youtube.com" && !!list && !list.startsWith("RD");
  } catch {
    return false;
  }
}

export const watchUrl = (id: string) => `https://www.youtube.com/watch?v=${id}`;
export const thumbnail = (id: string) => `https://i.ytimg.com/vi/${id}/mqdefault.jpg`;
export const bigThumbnail = (id: string) => `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;

/** 7272 -> "2:01:12", 312 -> "5:12". */
export function formatDuration(seconds?: number): string {
  if (seconds === undefined || !Number.isFinite(seconds) || seconds < 0) return "–";
  const s = Math.floor(seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}
