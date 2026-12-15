import { listProjectEntries } from "./raycast";
import { globalScopes, projectScopes, Scope, scopeDisplayName } from "./scope";

export interface Target {
  scope: Scope;
  label: string;
}

/**
 * Files a whole-file action (default model, presets) can be applied to: the global config, the
 * CLI/TUI settings when asked for, and one file per project (`.opencode/opencode.json` when it
 * exists, since it wins, otherwise `opencode.json`).
 */
export async function loadTargets(includeCli = false): Promise<Target[]> {
  const scopes = globalScopes();
  const targets: Target[] = [{ scope: scopes.find((s) => s.kind === "global")!, label: "Global" }];
  if (includeCli) targets.push({ scope: scopes.find((s) => s.kind === "cli")!, label: "CLI & TUI Settings" });
  for (const project of await listProjectEntries()) {
    const [direct, dotDir] = projectScopes(project.dir);
    const scope = dotDir.exists ? dotDir : direct;
    targets.push({ scope, label: scopeDisplayName(scope) });
  }
  return targets;
}
