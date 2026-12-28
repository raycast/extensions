import { Clipboard, getSelectedText, showHUD } from "@raycast/api";

export const fetchInputItem = async (text: string) => {
  const input = text || (await getSelectedText().catch(() => "")) || (await Clipboard.readText().catch(() => ""));
  if (input?.trim()) return input;
  await showHUD("Enter, select, or copy text to convert");
};
