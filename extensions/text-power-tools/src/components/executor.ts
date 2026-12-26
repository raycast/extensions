import { Clipboard, Toast, getSelectedText, showHUD, showToast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { runDefinition } from "../lib/execute";
import { CommandDefinition, ExecutionResult } from "../lib/types";
import { getTransformSettings } from "./settings";
import { clearHistory, getTextSlot, parseSlotId, pushHistory, setTextSlot } from "./storage";

export type DeliveryMode = "paste" | "copy";

export interface DeliveryOptions {
  useHUD?: boolean;
}

function formatDeliveryMessage(base: string, warning?: string): string {
  return warning ? `${base} — Warning: ${warning}` : base;
}

export function commandNeedsInput(command: CommandDefinition): boolean {
  return command.kind === "transform" || command.kind === "setSlot";
}

export async function readInputAndClipboard(
  options: { readSelection?: boolean } = {},
): Promise<{ input: string; clipboard: string }> {
  const clipboard = (await Clipboard.readText()) ?? "";
  let input = clipboard;
  if (options.readSelection !== false) {
    try {
      const selected = await getSelectedText();
      if (selected) {
        input = selected;
      }
    } catch {
      // No selection available; fall back to clipboard
    }
  }
  return { input, clipboard };
}

export async function executeCommandDefinition(
  definition: CommandDefinition,
  params: Record<string, string>,
  currentInput: string,
  currentClipboard: string,
): Promise<ExecutionResult> {
  const settings = getTransformSettings();
  let res: ExecutionResult;

  switch (definition.kind) {
    case "clearHistory":
      await clearHistory(definition.historyKeys);
      res = {
        output: "",
        message: `Cleared history: ${definition.title}`,
        sideEffectOnly: true,
      };
      break;
    case "setSlot": {
      const slotId = parseSlotId(params.slot);
      const content = params.content || currentInput;
      await setTextSlot(slotId, content);
      res = {
        output: content,
        message: `Saved to Text Slot ${slotId}`,
        sideEffectOnly: true,
      };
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
      res = runDefinition(definition, {
        input: currentInput,
        clipboard: currentClipboard,
        params,
        settings,
      });
      break;
  }

  for (const p of definition.parameters ?? []) {
    if (p.historyKey && params[p.name]) {
      await pushHistory(p.historyKey, params[p.name]);
    }
  }

  return res;
}

/**
 * Pastes `output` into the frontmost app. If the command also produced a separate
 * `clipboardText` (for example `filterLines` with `target: "cut"`), restore it
 * shortly after pasting succeeds so macOS pasteboard doesn't end up holding `output`.
 */
export async function pasteResultPreservingClipboard(result: ExecutionResult): Promise<void> {
  await Clipboard.paste(result.output);
  if (result.clipboardText !== undefined) {
    await new Promise((resolve) => setTimeout(resolve, 250));
    await Clipboard.copy(result.clipboardText);
  }
}

export async function deliverResult(
  command: CommandDefinition,
  result: ExecutionResult,
  mode: DeliveryMode,
  options: DeliveryOptions = {},
): Promise<void> {
  const useHUD = options.useHUD !== false;

  if (result.sideEffectOnly) {
    const message = formatDeliveryMessage(result.message ?? command.title, result.warning);
    if (useHUD) {
      await showHUD(message);
    } else {
      await showToast({
        style: result.warning ? Toast.Style.Failure : Toast.Style.Success,
        title: command.title,
        message,
      });
    }
    return;
  }

  if (mode === "copy" || result.copyOnly) {
    const content = result.copyOnly ? (result.clipboardText ?? result.output) : result.output;
    await Clipboard.copy(content);
    const copyMessage =
      mode === "copy" && !result.copyOnly && result.clipboardText !== undefined
        ? `Copied remaining lines: ${command.title}`
        : (result.message ?? `Copied: ${command.title}`);
    await showHUD(formatDeliveryMessage(copyMessage, result.warning));
    return;
  }

  await pasteResultPreservingClipboard(result);
  await showHUD(formatDeliveryMessage(result.message ?? `Pasted: ${command.title}`, result.warning));
}

export async function runNoViewCommand(command: CommandDefinition): Promise<void> {
  try {
    const { input, clipboard } = commandNeedsInput(command)
      ? await readInputAndClipboard()
      : { input: "", clipboard: "" };

    const res = await executeCommandDefinition(command, {}, input, clipboard);
    await deliverResult(command, res, "paste", { useHUD: true });
  } catch (err) {
    await showFailureToast(err, { title: `Failed: ${command.title}` });
  }
}
