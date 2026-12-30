import { runDefinition } from "./execute";
import { isSensitiveRun } from "./outputHistory";
import { stripNonPersistableParams } from "./stickyParams";
import { CommandDefinition, DuplicateKeyOccurrence, TransformSettings } from "./types";

export interface PipelineStep {
  commandId: string;
  params: Record<string, string>;
  enabled?: boolean;
}

// Do not import the full registry into direct commands through storage.
export function savedStep(step: PipelineStep): PipelineStep {
  return { ...step, params: stripNonPersistableParams(step.commandId, step.params) };
}

export function needsSigningKey(step: PipelineStep) {
  return step.commandId === "textPowerTools.jwt" && step.params.direction === "encodeHS256";
}

export function getActivePipelineSteps(steps: readonly PipelineStep[], upToStepIndex?: number): PipelineStep[] {
  let candidates: readonly PipelineStep[];
  if (upToStepIndex === undefined) {
    candidates = steps;
  } else if (upToStepIndex < 0) {
    return [];
  } else {
    candidates = steps.slice(0, Math.floor(upToStepIndex) + 1);
  }
  return candidates.filter((step) => step.enabled !== false);
}

/** Command ids for steps 1..upToStepIndex+1 (or all steps), preserving original order. */
export function getPipelineStepIds(steps: readonly PipelineStep[], upToStepIndex?: number): string[] {
  const candidates =
    upToStepIndex === undefined ? steps : upToStepIndex < 0 ? [] : steps.slice(0, Math.floor(upToStepIndex) + 1);
  return candidates.map((step) => step.commandId);
}

export function pipelineHasSensitiveStep(
  steps: readonly PipelineStep[],
  extraPrivateIds: readonly string[] = [],
): boolean {
  return isSensitiveRun(
    "",
    steps.map((step) => step.commandId),
    extraPrivateIds,
  );
}

export function pipelineNeedsSigningKey(steps: readonly PipelineStep[], upToStepIndex?: number): boolean {
  return getActivePipelineSteps(steps, upToStepIndex).some(needsSigningKey);
}

export interface PipelineDefinition {
  id: string;
  name: string;
  description?: string;
  builtIn?: boolean;
  steps: PipelineStep[];
}

export interface PipelineStepTrace {
  stepIndex: number;
  commandId: string;
  title: string;
  output: string;
  lines: number;
  chars: number;
  requiresManualConfirmation?: boolean;
  confirmationReason?: string;
  duplicateKeys?: DuplicateKeyOccurrence[];
}

export interface PipelineHaltedInfo {
  stepIndex: number;
  commandId: string;
  title: string;
  reason: string;
  duplicateKeys?: DuplicateKeyOccurrence[];
}

export interface PipelineRunResult {
  output: string;
  steps: PipelineStepTrace[];
  warning?: string;
  requiresManualConfirmation?: boolean;
  confirmationReason?: string;
  duplicateKeys?: DuplicateKeyOccurrence[];
  haltedAtStep?: PipelineHaltedInfo;
}

function formatDuplicateKeyLocations(duplicateKeys?: DuplicateKeyOccurrence[]): string {
  if (!duplicateKeys || duplicateKeys.length === 0) {
    return "";
  }
  return duplicateKeys
    .map((entry) => {
      const locs = entry.occurrences.map((loc) => `${loc.line}:${loc.column}`).join(", ");
      return `${JSON.stringify(entry.key)} (${locs})`;
    })
    .join("; ");
}

export const STARTER_PIPELINES: PipelineDefinition[] = [
  {
    id: "builtin.clean-dedupe",
    name: "Clean & Dedupe List",
    description: "Trim lines, remove blank lines, natural sort ascending, and remove duplicate lines.",
    builtIn: true,
    steps: [
      { commandId: "textPowerTools.trimLines", params: { direction: "both" } },
      { commandId: "textPowerTools.cleanWhitespace", params: { mode: "removeBlankAll" } },
      { commandId: "textPowerTools.sortLines", params: { method: "natural", direction: "ascending" } },
      { commandId: "textPowerTools.deduplicateLines", params: { mode: "removeAll", sensitivity: "sensitive" } },
    ],
  },
  {
    id: "builtin.extract-emails",
    name: "Extract & Sort Unique Emails",
    description: "Extract unique email addresses and sort them alphabetically (case-insensitive).",
    builtIn: true,
    steps: [
      { commandId: "textPowerTools.extractPatterns", params: { pattern: "emails", unique: "yes" } },
      { commandId: "textPowerTools.sortLines", params: { method: "alphabeticalInsensitive", direction: "ascending" } },
    ],
  },
  {
    id: "builtin.normalize-slugify",
    name: "Normalize & Slugify",
    description: "Strip diacritics and convert text into a URL-safe slug.",
    builtIn: true,
    steps: [
      { commandId: "textPowerTools.sanitizeText", params: { mode: "diacritics" } },
      { commandId: "textPowerTools.slugify", params: {} },
    ],
  },
  {
    id: "builtin.minify-base64",
    name: "Minify JSON & Base64",
    description: "Minify JSON and Base64-encode the resulting payload.",
    builtIn: true,
    steps: [
      { commandId: "textPowerTools.prettifyMinify", params: { language: "json", mode: "minify", indent: "2" } },
      { commandId: "textPowerTools.base64", params: { direction: "encode", scope: "whole" } },
    ],
  },
  {
    id: "builtin.flatten-sort-json",
    name: "Flatten JSON & Sort Keys",
    description: "Flatten nested JSON into dot-notation keys and sort keys ascending.",
    builtIn: true,
    steps: [
      { commandId: "textPowerTools.jsonTransform", params: { mode: "flatten" } },
      { commandId: "textPowerTools.sortJsonKeys", params: { direction: "ascending", indent: "2" } },
    ],
  },
];

export function runPipeline(
  steps: readonly PipelineStep[],
  commandsById: ReadonlyMap<string, CommandDefinition>,
  input: string,
  clipboard: string,
  settings: TransformSettings,
  retainStepOutputs = true,
  upToStepIndex?: number,
): PipelineRunResult {
  let current = input;
  const traces: PipelineStepTrace[] = [];
  const warnings: string[] = [];
  const lastIndex =
    upToStepIndex === undefined ? steps.length - 1 : Math.min(steps.length - 1, Math.floor(upToStepIndex));

  for (let stepIndex = 0; stepIndex <= lastIndex; stepIndex++) {
    const step = steps[stepIndex];
    if (step.enabled === false) {
      continue;
    }
    const definition = commandsById.get(step.commandId);
    if (!definition) {
      throw new Error(`Pipeline step ${stepIndex + 1}: unknown command "${step.commandId}".`);
    }
    if (definition.kind !== "transform" && definition.kind !== "generate") {
      throw new Error(`Pipeline step ${stepIndex + 1}: "${definition.title}" cannot run inside a pipeline.`);
    }

    const result = runDefinition(definition, {
      input: current,
      clipboard,
      params: step.params,
      settings,
    });

    if (result.warning) {
      warnings.push(result.warning);
    }

    const trace: PipelineStepTrace = {
      stepIndex,
      commandId: definition.id,
      title: definition.title,
      output: retainStepOutputs || result.requiresManualConfirmation ? result.output : "",
      lines: result.output.length === 0 ? 0 : result.output.split(/\r?\n/).length,
      chars: result.output.length,
    };

    if (result.requiresManualConfirmation) {
      const locationText = formatDuplicateKeyLocations(result.duplicateKeys);
      const baseReason = result.confirmationReason ?? result.warning ?? "Manual confirmation required.";
      const detailSuffix = locationText && !baseReason.includes(locationText) ? ` [${locationText}]` : "";
      const reason = `Pipeline halted at step ${stepIndex + 1} (${definition.title}): ${baseReason}${detailSuffix}`;
      trace.requiresManualConfirmation = true;
      trace.confirmationReason = reason;
      if (result.duplicateKeys) {
        trace.duplicateKeys = result.duplicateKeys;
      }
      traces.push(trace);
      const halted: PipelineHaltedInfo = {
        stepIndex,
        commandId: definition.id,
        title: definition.title,
        reason,
      };
      if (result.duplicateKeys) {
        halted.duplicateKeys = result.duplicateKeys;
      }
      const haltedResult: PipelineRunResult = {
        output: result.output,
        steps: traces,
        warning: warnings.length > 0 ? warnings.join("\n") : reason,
        requiresManualConfirmation: true,
        confirmationReason: reason,
        haltedAtStep: halted,
      };
      if (result.duplicateKeys) {
        haltedResult.duplicateKeys = result.duplicateKeys;
      }
      return haltedResult;
    }

    current = result.output;
    traces.push(trace);
  }

  return warnings.length > 0
    ? { output: current, steps: traces, warning: warnings.join("\n") }
    : { output: current, steps: traces };
}
