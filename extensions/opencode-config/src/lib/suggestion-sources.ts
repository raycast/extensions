import path from "node:path";
import type { JsonObject } from "./config-file";
import { listEntities } from "./entities";
import { findOpencode, parseModelList, runOpencode } from "./opencode-cli";
import { globalConfigDir } from "./paths";
import { loadExtensionSchema, preferences } from "./raycast";
import { loadScopeState, Scope } from "./scope";
import { BUILT_IN_AGENTS, BUILT_IN_THEMES, configModels, customThemes, SuggestionKind } from "./suggestions";

export interface Suggestion {
  value: string;
  title: string;
  section: string;
}

/** Models OpenCode knows about, from `opencode models`. Empty when the CLI isn't available. */
export async function cliModels(cwd?: string): Promise<string[]> {
  const binary = findOpencode(preferences().opencodePath);
  if (!binary) return [];
  try {
    return parseModelList(await runOpencode(binary, ["models"], { cwd, timeoutMs: 45_000 }));
  } catch {
    return [];
  }
}

function keysOf(value: unknown): string[] {
  return value && typeof value === "object" && !Array.isArray(value) ? Object.keys(value as JsonObject) : [];
}

export async function loadSuggestions(kind: SuggestionKind, scope: Scope): Promise<Suggestion[]> {
  const out: Suggestion[] = [];
  const add = (values: string[], section: string) => {
    for (const value of values) {
      if (!out.some((s) => s.value === value)) out.push({ value, title: value, section });
    }
  };
  if (kind === "theme") {
    const base = globalConfigDir();
    add(await customThemes([path.join(base, "themes"), path.join(base, "theme")]), "Custom Themes");
    add(BUILT_IN_THEMES, "Built-in Themes");
    return out;
  }
  const state = await loadScopeState(scope, loadExtensionSchema).catch(() => undefined);
  const merged = (state?.merged?.value ?? state?.doc.data ?? {}) as JsonObject;
  if (kind === "model") {
    add(configModels(merged), "Defined in Config");
    add((await cliModels(scope.projectDir)).sort(), "Available Models");
    return out;
  }
  const { own, inherited } = await listEntities(scope, "agents");
  add([...keysOf(merged.agents), ...keysOf(merged.agent), ...keysOf(merged.mode)], "Configured Agents");
  add(
    [...own, ...inherited].map((e) => e.id),
    "Markdown Agents",
  );
  add(BUILT_IN_AGENTS, "Built-in Agents");
  return out;
}
