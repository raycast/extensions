// Pure helpers for model selection. Kept separate so the priority logic is
// unit-testable. The manual Preferences "Model ID" is always a valid fallback,
// so a failed /models fetch never blocks chat.

import { ModelOption } from "./provider";

/**
 * Resolve the model actually used for a request.
 * Priority: explicit selection (dropdown/session) > manual preference > first
 * fetched model. Never throws; returns "" only when nothing is configured.
 */
export function resolveModel(
  selected: string | undefined,
  preferenceModel: string | undefined,
  fetched: readonly ModelOption[],
): string {
  if (selected && selected.trim()) return selected.trim();
  if (preferenceModel && preferenceModel.trim()) return preferenceModel.trim();
  return fetched[0]?.id ?? "";
}

/**
 * Build the dropdown option list, guaranteeing the currently effective model
 * appears even if it is not in the fetched list (manual config case).
 */
export function modelOptions(
  fetched: readonly ModelOption[],
  effective: string,
): ModelOption[] {
  const map = new Map<string, ModelOption>();
  for (const m of fetched) map.set(m.id, m);
  if (effective && !map.has(effective)) {
    map.set(effective, { id: effective, name: `${effective}（手动配置）` });
  }
  return [...map.values()];
}
