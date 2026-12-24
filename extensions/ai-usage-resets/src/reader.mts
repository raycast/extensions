import { accessSync, constants, existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { readCodex } from "./codex.mts";
import { readClaude } from "./claude.mts";
import {
  providers,
  reconcile,
  shouldQuery,
  shouldRefresh,
  type Provider,
  type Options,
  type Source,
  type State,
} from "./model.mts";

function findTool(name: string) {
  const dirs = [join(homedir(), ".local/bin"), "/opt/homebrew/bin", "/usr/local/bin"];
  if (name === "codex") dirs.push("/Applications/Codex.app/Contents/Resources");
  for (const dir of dirs) {
    const file = join(dir, name);
    try {
      accessSync(file, constants.X_OK);
      return file;
    } catch {
      /* Next standard location. */
    }
  }
}
async function fetchSource(provider: Provider, p: Options, assets: string, old?: Source): Promise<Source> {
  const binary = findTool(provider);
  if (!binary) return reconcile(old, undefined, Date.now(), "CLI not installed");
  try {
    if (provider === "codex") {
      const snapshot = await readCodex(binary, p.codexFull !== false);
      return reconcile(old, snapshot, Date.now(), "Check Codex sign-in");
    }
    const cwd = join(homedir(), "Library/Application Support/Reset Countdown/Claude Usage");
    if (!existsSync(cwd)) return reconcile(old, undefined, Date.now(), "Set up Claude usage folder");
    let reason = "Usage unavailable";
    const readings = await readClaude(assets, binary, (code) => {
      if (code === "CLI 3") reason = "Check Claude sign-in or setup";
      if (code === "CLI 2") reason = "Claude usage folder must be empty";
    });
    const at = Date.now();
    return reconcile(old, Object.keys(readings).length ? { at, readings } : undefined, at, reason);
  } catch {
    return reconcile(old, undefined, Date.now(), "Check local CLI");
  }
}

export async function refreshSources(p: Options, assets: string, old: State, force: boolean, read = fetchSource) {
  const next: State = {};
  await Promise.all(
    providers.map(async (provider) => {
      if (!shouldQuery(p, provider)) return;
      const previous = old[provider];
      next[provider] =
        force || shouldRefresh(previous, Date.now()) ? await read(provider, p, assets, previous) : previous;
    }),
  );
  return next;
}
