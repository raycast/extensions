import { homedir } from "node:os";
import { join } from "node:path";

/**
 * Where botd's local socket is, by the same rule as botd itself:
 * `$XDG_RUNTIME_DIR/botd/server.sock`, else `$XDG_STATE_HOME/botd/run/`,
 * where `XDG_STATE_HOME` defaults to `~/.local/state` on every platform.
 *
 * Raycast does not start from a shell, so it may not see the variables your
 * shell sets. Set the extension's Socket Path preference when they move it.
 */
export function defaultSocketPath(env: NodeJS.ProcessEnv = process.env, home = homedir()): string {
  if (env.XDG_RUNTIME_DIR) return join(env.XDG_RUNTIME_DIR, "botd", "server.sock");
  const state = env.XDG_STATE_HOME || join(home, ".local", "state");
  return join(state, "botd", "run", "server.sock");
}
