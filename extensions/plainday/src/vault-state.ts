import { SYSTEM } from "./log-script";

/**
 * Whether the vault can run the scripts yet, asked before each one (see runInObsidian in obsidian.ts).
 *
 * Kept apart from obsidian.ts, which needs Raycast, so a test can run it (vault-state.test.ts).
 */

/** "off" is a vault that has loaded with Plainday off, so waiting longer won't help */
export type VaultState = "ready" | "loading" | "off";

/**
 * The state, as an expression for the CLI's `eval`. It's sent as it is, so it has no line breaks,
 * which the CLI would rewrite. Templater is waited for only where it's on, so a note made while
 * Obsidian is still starting gets its template filled in. A plugin counts as on when community
 * plugins are on, it's turned on and it's installed: Obsidian's list of the plugins turned on can
 * still name one whose folder is gone.
 */
export const VAULT_STATE = [
  "((plugins, system) => {",
  "const on = (id) => plugins.isEnabled() && plugins.enabledPlugins.has(id) && !!plugins.manifests[id];",
  'const templater = "templater-obsidian";',
  "if (system?.Schedule && system?.CalendarSync)",
  'return !on(templater) || plugins.plugins[templater] ? "ready" : "loading";',
  'return app.workspace.layoutReady && !on("plainday") ? "off" : "loading";',
  `})(app.plugins, ${SYSTEM})`,
].join(" ");

/** The state in what the CLI printed; anything else (an error, nothing) is a vault that's still loading */
export function vaultStateIn(stdout: string): VaultState {
  const out = stdout.trim().replace(/^=>\s*/, "");
  return out === "ready" || out === "off" ? out : "loading";
}

/** What waitForVault needs from outside: the state right now, how to open the vault, and the clock */
export interface VaultHost {
  running(): Promise<boolean>;
  state(timeoutMs?: number): Promise<VaultState>;
  open(): Promise<unknown>;
  sleep(ms: number): Promise<unknown>;
  now(): number;
}

/**
 * Waits until `vault` can run the scripts, opening it first unless it's ready. Throws as soon as the
 * vault says Plainday is off, or once `waitMs` has passed.
 */
export async function waitForVault(vault: string, waitMs: number, host: VaultHost): Promise<void> {
  const ready = async (timeoutMs?: number) => {
    const state = await host.state(timeoutMs);
    if (state === "off") throw new Error("Plainday isn't on in this vault");
    return state === "ready";
  };
  if ((await host.running()) && (await ready())) return;
  await host.open();
  const deadline = host.now() + waitMs;
  while (host.now() < deadline) {
    await host.sleep(750);
    if (await ready(Math.min(5000, Math.max(1000, deadline - host.now())))) return;
  }
  throw new Error(
    `Obsidian didn't finish loading "${vault}" within ${waitMs / 1000} seconds. Try again once it's open.`,
  );
}
