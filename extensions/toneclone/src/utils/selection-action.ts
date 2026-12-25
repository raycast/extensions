import {
  Clipboard,
  launchCommand,
  LaunchType,
  getFrontmostApplication,
  getPreferenceValues,
  getSelectedText,
  showHUD,
  showToast,
  Toast,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { api } from "../api";
import { hasUsableSelection } from "./rewrite";
import { loadAllPersonas, resolveConfiguredPersona, resolveQuickPersona } from "./persona-resolver";
import { UsageLimitError, usageLimitToast } from "./usage-limit";

export type SelectionMode = "rewrite" | "humanize";

const LABELS: Record<SelectionMode, { progress: string; done: string; failure: string }> = {
  rewrite: { progress: "Rewriting in your voice", done: "Rewritten", failure: "Rewrite failed" },
  humanize: { progress: "Humanizing", done: "Humanized", failure: "Humanize failed" },
};

type Source = Awaited<ReturnType<typeof getFrontmostApplication>> | undefined;

async function stillFrontmost(source: Source) {
  if (!source?.path) return false;
  const current = await getFrontmostApplication().catch(() => undefined);
  return current?.path === source.path && current.bundleId === source.bundleId;
}

// Windows can briefly lose the selection while the launcher returns focus.
// Retry only missing reads, never a different selection or a generation request.
async function readSelection(source: Source, windows: boolean, verifying = false) {
  const delays = windows ? [150, 250, 500, 750] : [0];
  for (const delay of delays) {
    if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
    if ((windows || verifying) && !(await stillFrontmost(source))) return;
    const text = await getSelectedText().catch(() => undefined);
    if (text) {
      if ((windows || verifying) && !(await stillFrontmost(source))) return;
      return text;
    }
  }
}

export type Selection = { source: Source; selected: string };
export type Preview = Selection & { output: string; mode: SelectionMode };

export async function captureSelection(platform = process.platform): Promise<Selection> {
  const source = await getFrontmostApplication().catch(() => undefined);
  const text = await readSelection(source, platform === "win32");
  return { source, selected: hasUsableSelection(text) ? text : "" };
}

export async function replaceSelection({ source, selected, output }: Preview, platform = process.platform) {
  if (!output.trim()) throw new Error("Enter text before replacing the selection");
  if (!hasUsableSelection(selected) || (await readSelection(source, platform === "win32", true)) !== selected) {
    await Clipboard.copy(output);
    return "Selection changed or unavailable · result copied instead";
  }
  await Clipboard.paste(output);
}

export async function runOnSelection(mode: SelectionMode, instructions?: string, platform = process.platform) {
  return transformSelection(await captureSelection(platform), mode, instructions, platform);
}

export async function transformSelection(
  { source, selected }: Selection,
  mode: SelectionMode,
  instructions?: string,
  platform = process.platform,
  preview?: (result: Preview) => void,
): Promise<void> {
  const labels = LABELS[mode];
  if (!hasUsableSelection(selected)) {
    await showHUD("Select some text first, then run this command again");
    return;
  }

  const toast = await showToast({ style: Toast.Style.Animated, title: `${labels.progress}…` });
  try {
    // Rewrite always needs a persona. Humanize only uses one when the user set Default Persona;
    // otherwise the backend applies global StyleGuard words plus its default AI-tells bundle.
    const persona =
      mode === "rewrite"
        ? await resolveQuickPersona(await loadAllPersonas(), source?.name)
        : await resolveConfiguredPersona();
    if (mode === "rewrite" && !persona) {
      throw new Error("No ToneClone personas found. Create one at app.toneclone.ai/personas");
    }
    if (persona) toast.message = persona.name;

    const response =
      mode === "rewrite"
        ? await api.rewriteText({ personaId: persona!.personaId, text: selected, instructions })
        : await api.humanizeText({ text: selected, personaId: persona?.personaId });

    const output = response.content;
    if (!output?.trim()) {
      throw new Error("ToneClone returned an empty result");
    }
    if (mode === "humanize" && output === selected) {
      await toast.hide();
      await showHUD("No AI-sounding phrases found");
      return;
    }

    const { selectionOutput } = getPreferenceValues<Preferences>();
    const via = persona ? ` with ${persona.name}` : mode === "humanize" ? " with global StyleGuard" : "";
    const result = { source, selected, output, mode };
    if (selectionOutput === "preview") {
      await toast.hide();
      if (preview) return preview(result);
      try {
        await launchCommand({
          name: "selection-actions",
          type: LaunchType.UserInitiated,
          context: { preview: result },
        });
      } catch {
        await Clipboard.copy(output);
        await showHUD("Preview unavailable · result copied instead");
      }
      return;
    }
    const copied = selectionOutput === "copy";
    const fallback = copied ? await Clipboard.copy(output) : await replaceSelection(result, platform);
    await toast.hide();
    await showHUD(fallback || labels.done + via + (copied ? " · copied to clipboard" : ""));
  } catch (error) {
    await showFailureToast(
      error,
      error instanceof UsageLimitError ? usageLimitToast(error) : { title: labels.failure },
    );
  }
}
