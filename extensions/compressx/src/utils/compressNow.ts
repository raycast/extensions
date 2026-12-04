import { open, showHUD, showToast, Toast } from "@raycast/api";
import { ComprestoApp, supportsRichOptions } from "./checkInstall";
import { buildDeeplink } from "./deeplink";
import { getFileKind, pluralize } from "./files";
import { loadOptions } from "./options";
import { buildCompressParams, describeKinds, RunChoices, validateOptions } from "./params";
import { BUILT_IN_PRESETS, getSavedPresets } from "./presets";

/**
 * Sends `paths` to Compresto with the options last used in Compress Files, without showing a form.
 * Originals are never deleted from here. Returns undefined when nothing was sent.
 */
export const compressWithSavedOptions = async (
  app: ComprestoApp,
  paths: string[],
  choices: Omit<RunChoices, "removeInputFile"> = {},
  overrides: { outputFolder?: string } = {},
): Promise<{ sent: number; skipped: number } | undefined> => {
  const files = paths.map((filePath) => ({ path: filePath, kind: getFileKind(filePath) }));
  const supported = files.filter((file) => file.kind !== "unsupported");
  if (supported.length === 0) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Nothing to compress",
      message: "Compresto supports videos, images, GIFs, PDFs and EPUBs",
    });
    return undefined;
  }

  const saved = await loadOptions();
  const options = { ...saved, ...overrides };
  // A preset deleted in the app since it was chosen falls back to the options below it.
  if (options.preset && supportsRichOptions(app)) {
    const presets = [...BUILT_IN_PRESETS, ...(await getSavedPresets(app.bundleIds))];
    if (!presets.some((preset) => preset.id === options.preset)) options.preset = "";
  }

  const selection = describeKinds(supported.map((file) => file.kind));
  const runChoices: RunChoices = { ...choices, removeInputFile: false };
  const errors = Object.values(validateOptions(options, selection, app, runChoices)).filter(Boolean);
  if (errors.length > 0) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Check your saved options",
      message: `${errors[0]}. Run Compress Files to fix it.`,
    });
    return undefined;
  }

  const params = buildCompressParams(options, selection, app, runChoices);
  try {
    await open(
      buildDeeplink(
        "open",
        supported.map((file) => file.path),
        params,
      ),
    );
  } catch (error) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Could not open Compresto",
      message: error instanceof Error ? error.message : String(error),
    });
    return undefined;
  }
  return { sent: supported.length, skipped: files.length - supported.length };
};

export const showSentHUD = async (result: { sent: number; skipped: number }, suffix = ""): Promise<void> => {
  const skipped = result.skipped > 0 ? `, skipped ${pluralize(result.skipped, "file")}` : "";
  await showHUD(`Compressing ${pluralize(result.sent, "item")} with Compresto${skipped}${suffix}`);
};
