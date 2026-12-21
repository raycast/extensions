import { Clipboard, getPreferenceValues, getSelectedText, showHUD, showToast, Toast } from "@raycast/api";
import { translateText } from "./flisk";

export default async function Command() {
  const { primaryLanguage, defaultAction } = getPreferenceValues<{ primaryLanguage: string; defaultAction?: string }>();
  let text = "";
  try {
    text = await getSelectedText();
  } catch {
    text = (await Clipboard.readText()) ?? "";
  }
  if (!text.trim()) {
    await showHUD("Select some text first");
    return;
  }
  const toast = await showToast({ style: Toast.Style.Animated, title: `Translating to ${primaryLanguage}…` });
  try {
    const out = await translateText(text, primaryLanguage);
    toast.hide();
    if (defaultAction === "paste") {
      await Clipboard.paste(out);
      await showHUD("Pasted translation");
    } else {
      await Clipboard.copy(out);
      await showHUD(`Copied: ${out.slice(0, 60)}`);
    }
  } catch (e) {
    toast.style = Toast.Style.Failure;
    toast.title = "Translation failed";
    toast.message = e instanceof Error ? e.message : String(e);
  }
}
