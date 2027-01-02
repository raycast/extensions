import { LocalStorage, getPreferenceValues } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { DEFAULT_HOME, Engine, expandHome, findEngine } from "./engine";
import { createSearch } from "./search";
import type { CategoryCounts, Favourite } from "./types";

/**
 * The extension talks to motif through its CLI with `--json`, and searches
 * through the server that the CLI starts. Every call is an execFile with an
 * argument array, so a search query never reaches a shell.
 */

/** A failure motif reported, with its advice on what to do about it. */
export class MotifError extends Error {
  override name = "MotifError";

  constructor(
    message: string,
    readonly hint?: string,
    /** motif's own code for the failure, such as `NOT_FOUND`. */
    readonly code?: string,
  ) {
    super(message);
  }
}

export function errorText(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return error instanceof MotifError && error.hint ? `${message} ${error.hint}` : message;
}

interface Envelope<T> {
  ok: boolean;
  data: T;
  error?: { message: string; hint?: string; code?: string };
}

const COMMAND_KEY = "motif-command-path";

let engine: Promise<Engine> | undefined;
let enginePreference: string | undefined;

export function resolvedHome(): string {
  return expandHome(getPreferenceValues<Preferences>().dataDirectory?.trim() || DEFAULT_HOME);
}

/** The engine, looked up once per command launch, or again after a failure. */
function currentEngine(): Promise<Engine> {
  const configured = getPreferenceValues<Preferences>().motifPath?.trim();
  if (engine && enginePreference !== configured) forgetEngine();
  enginePreference = configured;
  engine ??= findEngine({
    configured,
    memory: {
      get: () => LocalStorage.getItem<string>(COMMAND_KEY),
      set: (command) => LocalStorage.setItem(COMMAND_KEY, command),
    },
  });
  engine.catch(forgetEngine);
  return engine;
}

function forgetEngine() {
  engine = undefined;
}

/** Run `motif <args> --json` and return its data. Throws an AbortError when `signal` stops it. */
export async function motif<T>(
  args: string[],
  { signal, timeout = 30_000 }: { signal?: AbortSignal; timeout?: number } = {},
): Promise<T> {
  const { file, args: prefix } = await currentEngine();
  const home = getPreferenceValues<Preferences>().dataDirectory?.trim();
  const flags = ["--json", "--quiet", "--no-color", ...(home ? ["--home", expandHome(home)] : [])];
  const env = { ...process.env, NODE_NO_WARNINGS: "1" };

  return new Promise<T>((resolve, reject) => {
    execFile(
      file,
      [...prefix, ...flags, ...args],
      { encoding: "utf8", maxBuffer: 32 * 1024 * 1024, timeout, signal, env },
      (error, stdout, stderr) => {
        if (error?.name === "AbortError") return reject(error);
        const envelope = parseEnvelope<T>(stdout);
        if (envelope?.ok) return resolve(envelope.data);
        if (envelope?.error) {
          const { message, hint, code } = envelope.error;
          return reject(new MotifError(message, hint, code));
        }
        // No answer at all: motif may have moved or been rebuilt, so look for it again next time.
        forgetEngine();
        if (error?.killed) return reject(new MotifError(`motif did not answer within ${timeout / 1000} seconds.`));
        const detail = (stderr || error?.message || "it printed nothing").trim().split("\n").slice(-3).join("\n");
        reject(new MotifError(`motif failed: ${detail}`));
      },
    );
  });
}

function parseEnvelope<T>(stdout: string): Envelope<T> | null {
  try {
    return JSON.parse(stdout);
  } catch {
    return null;
  }
}

/** Reuse an already-running gallery server without spawning Node. */
async function runningServer(): Promise<string | null> {
  const home = resolvedHome();
  const stateFile = path.join(home, "gallery.json");
  try {
    const state = JSON.parse(fs.readFileSync(stateFile, "utf8")) as { port?: number; url?: string };
    if (!Number.isInteger(state.port) || state.port! <= 0 || state.port! > 65535) return null;
    // If the CLI script was rebuilt after the server started, let `--detach` replace it.
    const { args: prefix } = await currentEngine();
    const script = prefix[0];
    if (script && fs.statSync(script).mtimeMs > fs.statSync(stateFile).mtimeMs) return null;
    const url = `http://127.0.0.1:${state.port}/`;
    const response = await fetch(`${url}api/ping`, { signal: AbortSignal.timeout(800) });
    if (!response.ok) return null;
    const ping = (await response.json()) as { app?: string };
    return ping.app === "motif-gallery" ? url : null;
  } catch {
    return null;
  }
}

export const search = createSearch({
  start: async () =>
    (await runningServer()) ?? (await motif<{ url: string }>(["gallery", "--detach", "--no-open"])).url,
  run: motif,
});

/** Views show their own error state, so the hooks need no toast on top of it. */
export const shownByView = () => {};

/** What `motif <args>` returns. The last answer shows at once, while a fresh one loads. */
export function useMotif<T>(args: string[], { execute = true } = {}) {
  const home = resolvedHome();
  return useCachedPromise((_home: string, ...argv: string[]) => motif<T>(argv), [home, ...args], {
    execute,
    keepPreviousData: true,
    onError: shownByView,
  });
}

/** Favorite component IDs in the active data directory, with immediate local updates after mutations. */
export function useFavourites() {
  const { data, error, revalidate, mutate } = useMotif<Favourite[]>(["fav", "list"]);
  const ids = new Set((error ? [] : (data ?? [])).map((fav) => fav.componentId));
  const set = (id: string, favourite: boolean) => {
    void mutate(Promise.resolve(), {
      optimisticUpdate: (prev = []) =>
        favourite
          ? prev.some((item) => item.componentId === id)
            ? prev
            : [...prev, { componentId: id }]
          : prev.filter((item) => item.componentId !== id),
      shouldRevalidateAfter: true,
    });
  };
  return { has: (id: string) => ids.has(id), set, revalidate };
}

/** Sound effects have nothing to show, so every view leaves them out. */
export const WITHOUT_SOUND = ["--exclude-category", "sound"];

/** Libraries and categories with their counts. */
export const useCategories = (options?: { execute?: boolean }) =>
  useMotif<CategoryCounts>(["categories", ...WITHOUT_SOUND], options);
