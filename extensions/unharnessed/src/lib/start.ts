import { Alert, confirmAlert } from "@raycast/api";
import { ALERT_TEXT_MAX, KIND_LABEL, oneLine } from "@/lib/format";
import { launchRun } from "@/lib/runs/launch";
import type { LaunchSpec } from "@/lib/runs/launch";
import type { RunView } from "@/lib/runs/types";

/**
 * What a user confirms before a run starts: the folder, the objective, the budget
 * or limits, and every gate command verbatim. Unharnessed never asks before it
 * runs a command, so this is the only gate.
 */
export function confirmationLines(spec: LaunchSpec): { name: string; value: string }[] {
  const lines = [
    { name: "Folder", value: spec.cwd },
    { name: spec.kind === "ask" ? "Question" : "Objective", value: spec.objective.trim() },
  ];
  if (spec.tokenBudget)
    lines.push({ name: "Token budget", value: `${spec.tokenBudget.toLocaleString("en-US")} tokens` });
  spec.gates?.forEach((gate, index) => lines.push({ name: `Gate ${index + 1}`, value: gate }));
  if (spec.kind === "autonomous") {
    const limits = spec.limits ?? {};
    const limit = (name: string, value: number | undefined, unit: string) =>
      lines.push({
        name,
        value: value === undefined ? "Unharnessed default" : `${value.toLocaleString("en-US")} ${unit}`,
      });
    limit("Max turns", limits.maxTurns, "turns");
    limit("Max continuations", limits.maxContinuations, "continuations");
    limit("Max tokens", limits.maxTokens, "tokens");
    limit("Timeout", limits.timeoutMinutes, "minutes");
  }
  if (spec.model) lines.push({ name: "Model", value: spec.model });
  if (spec.thinking) lines.push({ name: "Reasoning effort", value: spec.thinking });
  return lines;
}

/** Free text cut in the alert; every other line, gate commands included, is shown whole. */
const CLIPPED = new Set(["Objective", "Question"]);

/**
 * Asks for confirmation, then starts the run. Returns undefined when the user cancels. The objective is cut
 * to fit the alert, which does not scroll; gate commands stay verbatim.
 */
export async function confirmAndLaunch(spec: LaunchSpec): Promise<RunView | undefined> {
  const message = confirmationLines(spec)
    .map((line) => `${line.name}: ${CLIPPED.has(line.name) ? oneLine(line.value, ALERT_TEXT_MAX) : line.value}`)
    .join("\n");
  const confirmed = await confirmAlert({
    title: spec.kind === "ask" ? "Ask Unharnessed?" : `Start ${KIND_LABEL[spec.kind].toLowerCase()} run?`,
    message: `${message}\n\nUnharnessed runs commands in this folder without asking.`,
    primaryAction: { title: "Start", style: Alert.ActionStyle.Default },
  });
  if (!confirmed) return undefined;
  return launchRun(spec);
}
