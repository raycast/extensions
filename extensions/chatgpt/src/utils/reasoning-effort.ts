import type { Model, ReasoningEffort } from "../type";

export const REASONING_EFFORTS: readonly ReasoningEffort[] = [
  "none",
  "minimal",
  "low",
  "medium",
  "high",
  "xhigh",
  "max",
];

export function parseReasoningEffort(value: unknown): ReasoningEffort | undefined {
  return REASONING_EFFORTS.includes(value as ReasoningEffort) ? (value as ReasoningEffort) : undefined;
}

type ReasoningSettings = Pick<Model, "enableReasoningEffortChange" | "reasoningEffort" | "option">;

/**
 * The effort selected for a model. An enabled model override wins; otherwise the global
 * preference applies. "none", a missing or an invalid global preference means no explicit
 * effort, so `undefined` is returned and the request leaves the effort to the provider.
 * An explicit model override to "none" is kept, with the existing gpt-6-astra workaround.
 */
export function resolveReasoningEffort(
  model: ReasoningSettings,
  globalReasoningEffort: unknown,
): ReasoningEffort | undefined {
  if (model.enableReasoningEffortChange) {
    return model.option === "gpt-6-astra" && model.reasoningEffort === "none" ? "low" : model.reasoningEffort;
  }
  const globalEffort = parseReasoningEffort(globalReasoningEffort);
  return globalEffort === "none" ? undefined : globalEffort;
}

/** Short label for the model list, including whether the effort comes from the global setting. */
export function reasoningEffortLabel(model: ReasoningSettings, globalReasoningEffort: unknown): string {
  if (model.enableReasoningEffortChange) {
    return model.reasoningEffort;
  }
  return `global: ${parseReasoningEffort(globalReasoningEffort) ?? "none"}`;
}
