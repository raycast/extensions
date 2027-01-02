import {
  Alert,
  Clipboard,
  PopToRootType,
  Toast,
  confirmAlert,
  getSelectedText,
  showHUD,
  showToast,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { runDefinition } from "../lib/execute";
import { InputReadPolicy, ResolvedInputSource, getInputReadPolicy } from "../lib/inputSource";
import { OutputHistoryStatus, evaluateOutputHistoryEntry, isSensitiveRun } from "../lib/outputHistory";
import { resolveSlugifyAlphabet, shouldOfferUnicodeSlugFallback } from "../lib/registry/case/slugify";
import { parseClearHistoryParams } from "../lib/registry/filter/clearFilterHistory";
import { filterPersistableParams } from "../lib/stickyParams";
import { HistoryClearScope } from "../lib/transforms/historyFilter";
import { CommandDefinition, ExecutionResult } from "../lib/types";
import { getRecordOutputHistory, getTransformSettings } from "./settings";
import {
  ClearHistoryPlan,
  applyClearHistoryPlan,
  getPrivateIds,
  getSavedCommandParams,
  getTextSlot,
  parseSlotId,
  planClearHistory,
  pushHistory,
  recordCommandUsage,
  recordOutputHistoryEntrySafe,
  saveCommandParams,
  saveLastOperation,
  setTextSlot,
} from "./storage";

export type DeliveryMode = "paste" | "copy";
export type { ResolvedInputSource } from "../lib/inputSource";

export type HistorySaveStatus = OutputHistoryStatus | "storage_error";

export interface HistorySaveResult {
  status: HistorySaveStatus;
  saved: boolean;
  entryId?: string;
  note?: string;
}

export interface DeliveryResult {
  status: "delivered" | "cancelled";
  history?: HistorySaveResult;
  warning?: string;
}

export interface DeliveryOptions {
  useHUD?: boolean;
}

export interface ExecuteCommandOptions {
  saveStickyParams?: boolean;
  recordHistory?: boolean;
  recordLastOperation?: boolean;
  chainSteps?: readonly { commandId: string }[];
  preview?: ExecutionResult;
}

const SLUGIFY_COMMAND_ID = "textPowerTools.slugify";
const MAX_CLEAR_HISTORY_ATTEMPTS = 3;
const MAX_ALERT_PREVIEW_CHARS = 500;

const runHistoryProvenance = new WeakMap<ExecutionResult, "private" | "privacy_error">();

export function isEmptyPasteOutput(text: string): boolean {
  return text.trim().length === 0;
}

export async function confirmPasteIfEmpty(
  text: string,
  label: string,
  options: { hasCutLines?: boolean } = {},
): Promise<boolean> {
  if (!isEmptyPasteOutput(text)) {
    return true;
  }
  try {
    const message = options.hasCutLines
      ? `The output to paste for "${label}" is empty or whitespace-only. Continuing will replace the current selection and copy cut lines to the clipboard.`
      : `The output to paste for "${label}" is empty or whitespace-only. Continuing will replace the current selection with blank text.`;
    return await confirmAlert({
      title: "Paste empty output?",
      message,
      primaryAction: { title: "Paste Anyway", style: Alert.ActionStyle.Destructive },
      dismissAction: { title: "Cancel", style: Alert.ActionStyle.Cancel },
    });
  } catch {
    return false;
  }
}

function formatDeliveryMessage(base: string, warning?: string, historyNote?: string): string {
  const withNote = historyNote ? `${base} · ${historyNote}` : base;
  return warning ? `${withNote} — Warning: ${warning}` : withNote;
}

function formatHistorySaveNote(
  status: HistorySaveStatus,
  inputOmittedReason?: "generator" | "input_too_large" | "missing_input",
  errorReason?: "privacy" | "write",
): string | undefined {
  switch (status) {
    case "saved_both":
      return "Saved input & output";
    case "saved_output_only":
      return inputOmittedReason === "input_too_large" ? "Saved output only (input too large)" : "Saved output only";
    case "private":
      return "Not saved (private)";
    case "disabled":
      return "Not saved (history disabled)";
    case "output_too_large":
      return "Not saved (output too large)";
    case "storage_error":
      return errorReason === "privacy" ? "Not saved (privacy check failed)" : "Not saved (storage error)";
    case "not_recordable":
      return undefined;
  }
}

function formatClearHistoryCategoryCounts(
  counts: { filter: number; extract: number },
  scope: HistoryClearScope,
): string {
  const parts: string[] = [];
  if (scope === "both" || scope === "filter") {
    parts.push(`Filter: ${counts.filter}`);
  }
  if (scope === "both" || scope === "extract") {
    parts.push(`Extract: ${counts.extract}`);
  }
  return parts.join(", ");
}

function formatClearHistoryTimeScope(olderThanDays: number): string {
  if (olderThanDays > 0) {
    return `older than ${olderThanDays} day${olderThanDays === 1 ? "" : "s"}`;
  }
  return "all ages (including undated entries)";
}

async function confirmClearHistoryPlan(plan: ClearHistoryPlan, recounted: boolean): Promise<boolean> {
  const messageLines = [
    recounted ? "History changed while waiting for confirmation. Counts have been recalculated." : "",
    `Entries to delete (${formatClearHistoryTimeScope(plan.olderThanDays)}):`,
    formatClearHistoryCategoryCounts(plan.counts, plan.scope),
    `Total: ${plan.counts.total}`,
    "Output history and other keys will not be affected.",
  ].filter(Boolean);
  try {
    return await confirmAlert({
      title: recounted ? "History changed — confirm updated deletion?" : "Clear matching history?",
      message: messageLines.join("\n"),
      primaryAction: { title: "Clear History", style: Alert.ActionStyle.Destructive },
      dismissAction: { title: "Cancel", style: Alert.ActionStyle.Cancel },
    });
  } catch {
    return false;
  }
}

export function commandNeedsInput(command: CommandDefinition): boolean {
  return command.kind === "transform" || command.kind === "setSlot";
}

export async function readInputAndClipboard(
  options: { readSelection?: boolean; commandId?: string; readPolicy?: InputReadPolicy } = {},
): Promise<{ input: string; clipboard: string; resolvedSource: ResolvedInputSource }> {
  const effectivePolicy: InputReadPolicy =
    options.readPolicy ?? (options.commandId ? getInputReadPolicy(options.commandId) : "dual");

  if (effectivePolicy === "single") {
    if (options.readSelection !== false) {
      try {
        const selected = await getSelectedText();
        if (selected) {
          return { input: selected, clipboard: "", resolvedSource: "selection" };
        }
      } catch {
        // No selection available; fall back to clipboard
      }
    }
    const clipboard = (await Clipboard.readText()) ?? "";
    return { input: clipboard, clipboard, resolvedSource: clipboard ? "clipboard" : "empty" };
  }

  const clipboard = (await Clipboard.readText()) ?? "";
  let input = clipboard;
  let resolvedSource: ResolvedInputSource = clipboard ? "clipboard" : "empty";
  if (options.readSelection !== false) {
    try {
      const selected = await getSelectedText();
      if (selected) {
        input = selected;
        resolvedSource = "selection";
      }
    } catch {
      // No selection available; fall back to clipboard
    }
  }
  return { input, clipboard, resolvedSource };
}

export async function readInputForCommand(
  command: CommandDefinition,
  options: { readSelection?: boolean } = {},
): Promise<{ input: string; clipboard: string; resolvedSource: ResolvedInputSource }> {
  return readInputAndClipboard({ ...options, commandId: command.id });
}

export async function executeCommandDefinition(
  definition: CommandDefinition,
  params: Record<string, string>,
  currentInput: string,
  currentClipboard: string,
  options: ExecuteCommandOptions = {},
): Promise<ExecutionResult> {
  const settings = getTransformSettings();
  let res: ExecutionResult;

  switch (definition.kind) {
    case "clearHistory": {
      const { scope, olderThanDays } = parseClearHistoryParams(params);
      const ageLabel = olderThanDays > 0 ? ` older than ${olderThanDays} day${olderThanDays === 1 ? "" : "s"}` : "";
      let clearResult: ExecutionResult | undefined;
      let recounted = false;

      for (let attempt = 0; attempt < MAX_CLEAR_HISTORY_ATTEMPTS; attempt++) {
        const nowMs = Date.now();
        const plan = await planClearHistory(definition.historyKeys, { scope, olderThanDays, now: nowMs });
        if (plan.counts.total === 0) {
          clearResult = {
            output: "",
            message: "No matching history entries to clear",
            sideEffectOnly: true,
          };
          break;
        }
        const confirmed = await confirmClearHistoryPlan(plan, recounted);
        if (!confirmed) {
          clearResult = {
            output: "",
            message: "History clear cancelled — no entries deleted",
            sideEffectOnly: true,
          };
          break;
        }
        const applied = await applyClearHistoryPlan(plan);
        if (applied.status === "conflict") {
          recounted = true;
          continue;
        }
        if (applied.status === "nothing_to_clear") {
          clearResult = {
            output: "",
            message: "No matching history entries to clear",
            sideEffectOnly: true,
          };
          break;
        }
        const summary = formatClearHistoryCategoryCounts(applied.deletedCounts, scope);
        if (applied.status === "partial_failure") {
          clearResult = {
            output: "",
            message: `Partially cleared history (${summary})${ageLabel}`,
            warning: `Failed to update ${applied.failedKeys.length} history key${applied.failedKeys.length === 1 ? "" : "s"}`,
            sideEffectOnly: true,
          };
          break;
        }
        clearResult = {
          output: "",
          message: `Cleared ${applied.deletedCounts.total} history ${applied.deletedCounts.total === 1 ? "entry" : "entries"} (${summary})${ageLabel}`,
          sideEffectOnly: true,
        };
        break;
      }

      res = clearResult ?? {
        output: "",
        message: "History kept changing — no entries deleted",
        warning: "Please retry clearing history",
        sideEffectOnly: true,
      };
      break;
    }
    case "setSlot": {
      const slotId = parseSlotId(params.slot);
      const incoming = params.content || currentInput;
      if (params.mode === "append") {
        const existing = await getTextSlot(slotId);
        const separator = params.separator !== undefined ? params.separator : "\n";
        const content = existing ? `${existing}${separator}${incoming}` : incoming;
        await setTextSlot(slotId, content);
        res = {
          output: content,
          message: `Appended to Text Slot ${slotId}`,
          sideEffectOnly: true,
        };
      } else {
        await setTextSlot(slotId, incoming);
        res = {
          output: incoming,
          message: `Saved to Text Slot ${slotId}`,
          sideEffectOnly: true,
        };
      }
      break;
    }
    case "pasteSlot": {
      const slotId = parseSlotId(params.slot);
      const content = await getTextSlot(slotId);
      if (!content) {
        throw new Error(`Text Slot ${slotId} is empty.`);
      }
      res = {
        output: content,
        message: `Text Slot ${slotId}`,
      };
      break;
    }
    case "transform":
    case "generate":
      res =
        options.preview ??
        runDefinition(definition, {
          input: currentInput,
          clipboard: currentClipboard,
          params,
          settings,
        });
      break;
  }

  const stepIds = options.chainSteps?.map((step) => step.commandId);
  const persistable = filterPersistableParams(definition, params);
  let privateIds: string[] | undefined;
  let privacyCheckFailed = false;
  try {
    privateIds = await getPrivateIds();
  } catch {
    privacyCheckFailed = true;
  }

  if (privacyCheckFailed || !privateIds) {
    if (!res.sideEffectOnly && options.recordHistory !== false) {
      runHistoryProvenance.set(res, "privacy_error");
    }
  } else {
    const privateRun = isSensitiveRun(definition.id, stepIds, privateIds);
    if (privateRun) {
      if (!res.sideEffectOnly && options.recordHistory !== false) {
        runHistoryProvenance.set(res, "private");
      }
    } else {
      try {
        for (const p of definition.parameters ?? []) {
          if (p.historyKey && persistable[p.name]) await pushHistory(p.historyKey, persistable[p.name]);
        }
        if (options.saveStickyParams !== false && Object.keys(persistable).length) {
          await saveCommandParams(definition, persistable);
        }
      } catch {
        // Non-fatal: history/sticky-param writes should not break delivery.
      }
      if (!res.sideEffectOnly && options.recordHistory !== false) {
        res = {
          ...res,
          history: {
            input: definition.kind === "generate" ? undefined : currentInput,
            params: persistable,
            stepIds,
          },
        };
      }
    }
  }

  try {
    await recordCommandUsage(definition.id);
  } catch {
    // Non-fatal: usage tracking should never break command execution
  }

  if ((definition.kind === "transform" || definition.kind === "generate") && options.recordLastOperation !== false) {
    try {
      await saveLastOperation(definition, persistable);
    } catch {
      // Non-fatal: never break execution if saving last operation fails
    }
  }

  return res;
}

async function recordDelivery(
  command: CommandDefinition,
  result: ExecutionResult,
  output: string,
): Promise<HistorySaveResult> {
  const history = result.history;
  if (!history) {
    const provenance = runHistoryProvenance.get(result);
    if (provenance === "private") {
      return { status: "private", saved: false, note: formatHistorySaveNote("private") };
    }
    if (provenance === "privacy_error") {
      return {
        status: "storage_error",
        saved: false,
        note: formatHistorySaveNote("storage_error", undefined, "privacy"),
      };
    }
    return { status: "not_recordable", saved: false };
  }

  let enabled: boolean;
  try {
    enabled = getRecordOutputHistory();
  } catch {
    return {
      status: "storage_error",
      saved: false,
      note: formatHistorySaveNote("storage_error", undefined, "write"),
    };
  }

  let sensitiveIds: string[];
  try {
    sensitiveIds = await getPrivateIds();
  } catch {
    return {
      status: "storage_error",
      saved: false,
      note: formatHistorySaveNote("storage_error", undefined, "privacy"),
    };
  }

  try {
    const evaluation = evaluateOutputHistoryEntry({
      ...history,
      commandId: command.id,
      commandTitle: command.title,
      kind: command.kind,
      output,
      sensitiveIds,
      stepCount: history.isPipeline ? history.stepIds?.length : undefined,
      message: result.message,
      enabled,
    });
    if (!evaluation.entry) {
      return {
        status: evaluation.status,
        saved: false,
        note: formatHistorySaveNote(evaluation.status),
      };
    }
    const writeResult = await recordOutputHistoryEntrySafe(evaluation.entry);
    if (!writeResult.saved) {
      return {
        status: "storage_error",
        saved: false,
        note: formatHistorySaveNote("storage_error", undefined, "write"),
      };
    }
    return {
      status: evaluation.status,
      saved: true,
      entryId: writeResult.entryId,
      note: formatHistorySaveNote(evaluation.status, evaluation.inputOmittedReason),
    };
  } catch {
    // The destination already received the result. Never retry a delivery.
    return {
      status: "storage_error",
      saved: false,
      note: formatHistorySaveNote("storage_error", undefined, "write"),
    };
  }
}

export const DELIVERY_HUD_OPTIONS = {
  clearRootSearch: true,
  popToRootType: PopToRootType.Immediate,
} as const;

export async function showDeliveryHUD(title: string): Promise<void> {
  await showHUD(title, DELIVERY_HUD_OPTIONS);
}

export async function deliverResult(
  command: CommandDefinition,
  result: ExecutionResult,
  mode: DeliveryMode,
  options: DeliveryOptions = {},
): Promise<DeliveryResult> {
  const useHUD = options.useHUD !== false;

  if (result.sideEffectOnly) {
    const message = formatDeliveryMessage(result.message ?? command.title, result.warning);
    try {
      if (useHUD) {
        await showDeliveryHUD(message);
      } else {
        await showToast({
          style: result.warning ? Toast.Style.Failure : Toast.Style.Success,
          title: command.title,
          message,
        });
      }
    } catch {
      // Side effect already completed; notification errors must not trigger retries.
    }
    return { status: "delivered", warning: result.warning };
  }

  if (mode === "copy" || result.copyOnly) {
    const content = result.copyOnly ? (result.clipboardText ?? result.output) : result.output;
    await Clipboard.copy(content);
    const historyResult = await recordDelivery(command, result, content);
    const copyMessage =
      mode === "copy" && !result.copyOnly && result.clipboardText !== undefined
        ? `Copied remaining lines: ${command.title}`
        : (result.message ?? `Copied: ${command.title}`);
    try {
      await showDeliveryHUD(formatDeliveryMessage(copyMessage, result.warning, historyResult.note));
    } catch {
      // Destination already received the copied text; never retry delivery.
    }
    return { status: "delivered", history: historyResult, warning: result.warning };
  }

  const shouldPaste = await confirmPasteIfEmpty(result.output, command.title, {
    hasCutLines: result.clipboardText !== undefined,
  });
  if (!shouldPaste) {
    return { status: "cancelled" };
  }

  await Clipboard.paste(result.output);
  let warning = result.warning;
  if (result.clipboardText !== undefined) {
    await new Promise((resolve) => setTimeout(resolve, 250));
    try {
      await Clipboard.copy(result.clipboardText);
    } catch {
      warning = "Pasted, but could not restore cut lines to the clipboard";
    }
  }
  const historyResult = await recordDelivery(command, result, result.output);
  try {
    await showDeliveryHUD(
      formatDeliveryMessage(result.message ?? `Pasted: ${command.title}`, warning, historyResult.note),
    );
  } catch {
    // Destination already received the pasted text; never retry delivery.
  }
  return { status: "delivered", history: historyResult, warning };
}

export async function runNoViewCommand(command: CommandDefinition): Promise<DeliveryResult> {
  try {
    const { input, clipboard } = commandNeedsInput(command)
      ? await readInputForCommand(command)
      : { input: "", clipboard: "" };

    let runParams: Record<string, string> = {};
    let slugifyAlphabet: "ascii" | "unicode" | undefined;
    if (command.id === SLUGIFY_COMMAND_ID && command.kind === "transform") {
      const saved = await getSavedCommandParams(command.id).catch(() => undefined);
      slugifyAlphabet = resolveSlugifyAlphabet(saved?.alphabet);
      if (slugifyAlphabet === "unicode") {
        runParams = { alphabet: "unicode" };
      }
    }

    const res = await executeCommandDefinition(command, runParams, input, clipboard, { saveStickyParams: false });

    if (
      command.id === SLUGIFY_COMMAND_ID &&
      command.kind === "transform" &&
      shouldOfferUnicodeSlugFallback(slugifyAlphabet, res.output, input)
    ) {
      const separator = "-";
      const unicodeRes = runDefinition(command, {
        input,
        clipboard,
        params: { alphabet: "unicode", separator },
        settings: getTransformSettings(),
      });
      if (isEmptyPasteOutput(unicodeRes.output)) {
        try {
          await showToast({
            style: Toast.Style.Failure,
            title: command.title,
            message: "No slug could be generated from this input.",
          });
        } catch {
          // Non-fatal
        }
        return { status: "cancelled" };
      }
      const preview =
        unicodeRes.output.length > MAX_ALERT_PREVIEW_CHARS
          ? `${unicodeRes.output.slice(0, MAX_ALERT_PREVIEW_CHARS)}…`
          : unicodeRes.output;
      let confirmed = false;
      try {
        confirmed = await confirmAlert({
          title: "Latin slug is empty",
          message: `Suggested Unicode slug:\n${preview}`,
          primaryAction: { title: "چسباندن نسخهٔ یونیکد" },
          dismissAction: { title: "لغو", style: Alert.ActionStyle.Cancel },
        });
      } catch {
        return { status: "cancelled" };
      }
      if (!confirmed) {
        return { status: "cancelled" };
      }
      const finalResult: ExecutionResult = {
        ...res,
        ...unicodeRes,
        history: res.history
          ? {
              ...res.history,
              params: { ...res.history.params, alphabet: "unicode", separator },
            }
          : undefined,
      };
      return await deliverResult(command, finalResult, "paste", { useHUD: true });
    }

    if (command.id === SLUGIFY_COMMAND_ID && command.kind === "transform" && isEmptyPasteOutput(res.output)) {
      return { status: "cancelled" };
    }

    return await deliverResult(command, res, "paste", { useHUD: true });
  } catch (err) {
    try {
      await showFailureToast(err, { title: `Failed: ${command.title}` });
    } catch {
      // Non-fatal
    }
    return { status: "cancelled" };
  }
}
