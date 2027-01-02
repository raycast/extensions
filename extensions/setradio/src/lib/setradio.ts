// Raycast glue: preferences, toasts/HUDs and error messages around the CLI wrapper.
import { Clipboard, closeMainWindow, getPreferenceValues, showHUD, showToast, Toast } from "@raycast/api";
import { execFile } from "node:child_process";
import {
  CliMissingError,
  CommandError,
  INSTALL_HINT,
  isPlaylistUrl,
  NotRunningError,
  resolveCli,
  run,
  videoIdFrom,
} from "./cli";
import type { Command, Results, Track } from "./types";

export const EMBER = "#E5202E";

export function cliPath(): string {
  return resolveCli(getPreferenceValues<Preferences>().cliPath);
}

/** Async so a missing CLI becomes a rejection, not a synchronous throw. */
export async function sr<C extends Command>(cmd: C, args: (string | number)[] = []): Promise<Results[C]> {
  return run(cliPath(), cmd, args);
}

export const titleOf = (t?: Track) => t?.title ?? t?.id ?? "unknown set";

/** Short message for HUDs and toasts. */
export function describeError(e: unknown): string {
  if (e instanceof CliMissingError) return `setradio not found. Run: ${INSTALL_HINT}`;
  if (e instanceof NotRunningError) return "SetRadio isn't running";
  const msg = e instanceof Error ? e.message : String(e);
  // yt-dlp's network errors are long tracebacks; say what they mean.
  if (/Failed to resolve|nodename nor servname|Network is unreachable|Connection refused|timed out/i.test(msg))
    return "Can't reach YouTube. Check your internet connection and try again.";
  return msg;
}

/** Wraps a no-view command: runs it, then shows one HUD line. */
export async function hotkey(work: () => Promise<string>): Promise<void> {
  try {
    await showHUD(await work());
  } catch (e) {
    await showHUD(`⚠️ ${describeError(e)}`);
  }
}

/** Runs a mutating command from a view with an animated toast; returns the result or undefined on failure. */
export async function withToast<T>(
  title: string,
  work: () => Promise<T>,
  done: (r: T) => string,
  opts: { closeWindow?: boolean } = {},
): Promise<T | undefined> {
  const toast = await showToast({ style: Toast.Style.Animated, title });
  try {
    const r = await work();
    if (opts.closeWindow) {
      await closeMainWindow();
      await showHUD(done(r));
    } else {
      toast.style = Toast.Style.Success;
      toast.title = done(r);
    }
    return r;
  } catch (e) {
    toast.style = Toast.Style.Failure;
    toast.title = describeError(e);
    return undefined;
  }
}

/** `/usr/bin/open` with an argument array (never a shell string). */
export function openWith(args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    execFile("/usr/bin/open", args, (err) => (err ? reject(err) : resolve()));
  });
}

export const openSetRadioApp = () => openWith(["-a", "SetRadio"]);

/** Clipboard text as a video id/URL; throws a user-facing message otherwise. */
export async function copiedVideo(): Promise<string> {
  const text = (await Clipboard.readText())?.trim() ?? "";
  if (!videoIdFrom(text)) throw new CommandError("Clipboard has no YouTube link");
  return text;
}

/** Clipboard text as a video or playlist link. */
export async function copiedSteerLink(): Promise<string> {
  const text = (await Clipboard.readText())?.trim() ?? "";
  if (!videoIdFrom(text) && !isPlaylistUrl(text))
    throw new CommandError("Clipboard has no YouTube video or playlist link");
  return text;
}

export function seedMessage(r: Results["seed"]): string {
  if (r.message) return `🧭 ${r.message}`;
  const next = r.queued_next ?? [];
  return next.length ? `🧭 Steering. Up next: ${titleOf(next[0])}` : "🧭 Steering from this set";
}
