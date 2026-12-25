import { Clipboard, Toast, getSelectedText, showHUD, showToast } from "@raycast/api";
import { CommandDefinition, ExecutionResult } from "../lib/types";
import { getTransformSettings } from "./settings";
import { clearHistory, getTextSlot, pushHistory, setTextSlot } from "./storage";

export async function executeCommandDefinition(
  definition: CommandDefinition,
  params: Record<string, string>,
  currentInput: string,
  currentClipboard: string,
  options: { useHUD?: boolean; recordHistory?: boolean } = {},
): Promise<ExecutionResult | null> {
  const settings = getTransformSettings();

  if (options.recordHistory) {
    for (const p of definition.parameters ?? []) {
      if (p.historyKey && params[p.name]) {
        await pushHistory(p.historyKey, params[p.name]);
      }
    }
  }

  if (definition.kind === "clearHistory" && definition.historyKey) {
    await clearHistory(definition.historyKey);
    if (options.useHUD) {
      await showHUD(`Cleared history: ${definition.title}`);
    } else {
      await showToast({ style: Toast.Style.Success, title: "History cleared", message: definition.title });
    }
    return { output: "", message: "History cleared." };
  }

  if (definition.kind === "setSlot") {
    const slotId = Number.parseInt(params.slot || "1", 10) || 1;
    const content = params.content || currentInput;
    await setTextSlot(slotId, content);
    if (options.useHUD) {
      await showHUD(`Saved to Text Slot ${slotId}`);
    } else {
      await showToast({
        style: Toast.Style.Success,
        title: `Saved to Text Slot ${slotId}`,
        message: content.slice(0, 60) || "(empty)",
      });
    }
    return { output: content, message: `Saved to text slot ${slotId}.` };
  }

  if (definition.kind === "pasteSlot") {
    const slotId = Number.parseInt(params.slot || "1", 10) || 1;
    const content = await getTextSlot(slotId);
    if (!content) {
      await showToast({ style: Toast.Style.Failure, title: `Text Slot ${slotId} is empty` });
      return null;
    }
    return { output: content, message: `Text Slot ${slotId}` };
  }

  const res = definition.execute({
    input: currentInput,
    clipboard: currentClipboard,
    params,
    settings,
  });

  if (res.clipboardText !== undefined) {
    await Clipboard.copy(res.clipboardText);
  }

  return res;
}

/**
 * Pastes `output` into the frontmost app. If the command also wrote a separate
 * `clipboardText` (for example `filterLines` with `target: "cut"`), restore it
 * shortly after pasting so macOS pasteboard doesn't end up holding `output`.
 */
export async function pasteResultPreservingClipboard(result: ExecutionResult): Promise<void> {
  await Clipboard.paste(result.output);
  if (result.clipboardText !== undefined && result.clipboardText !== result.output) {
    await new Promise((resolve) => setTimeout(resolve, 150));
    await Clipboard.copy(result.clipboardText);
  }
}

export async function runNoViewCommand(command: CommandDefinition): Promise<void> {
  try {
    const clip = (await Clipboard.readText()) ?? "";
    let input = clip;
    try {
      const selected = await getSelectedText();
      if (selected) {
        input = selected;
      }
    } catch {
      // No selection available; fall back to clipboard
    }

    const res = await executeCommandDefinition(command, {}, input, clip, { useHUD: true });
    if (!res || command.kind === "clearHistory" || command.kind === "setSlot") {
      return;
    }

    await pasteResultPreservingClipboard(res);
    await showHUD(res.message ?? `Pasted: ${command.title}`);
  } catch (err) {
    await showToast({
      style: Toast.Style.Failure,
      title: `Failed: ${command.title}`,
      message: err instanceof Error ? err.message : String(err),
    });
  }
}
