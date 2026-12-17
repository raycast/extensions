import { Clipboard, type Tool } from "@raycast/api";
import { basename } from "path";

import { exportForClipboard } from "../api/export";
import { itemInfo, itemNoun } from "../ai/confirm";
import { fields } from "../ai/input";
import { type ToolItem, itemById, toolItem } from "../ai/items";
import { explained } from "../failure";

type Input = {
  /** The item's id, as search-photos returns it. */
  id: string;
};

/** Asks before replacing what the clipboard holds. */
export const confirmation: Tool.Confirmation<Input> = (input) =>
  explained(async () => {
    const asset = await itemById(fields(input).id);
    return { message: `Copy this ${itemNoun(asset)} to the clipboard?`, ...(await itemInfo(asset)) };
  });

/**
 * Copies one item to the clipboard as Copy to Clipboard does: exported from Photos with its edits,
 * an unedited PNG, JPEG, GIF or video as its original file.
 */
export default function tool(input: Input): Promise<{ copied: ToolItem; file: string }> {
  return explained(async () => {
    const asset = await itemById(fields(input).id);
    const file = await exportForClipboard(asset);
    await Clipboard.copy({ file });
    return { copied: toolItem(asset), file: basename(file) };
  });
}
