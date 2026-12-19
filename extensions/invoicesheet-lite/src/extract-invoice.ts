import { Clipboard, showHUD } from "@raycast/api";
import { extractInvoiceFields, formatInvoiceFields } from "./invoice";

export default async function Command() {
  try {
    const text = await Clipboard.readText();
    if (!text || text.trim().length === 0) {
      await showHUD("Clipboard is empty — copy invoice text first");
      return;
    }
    const formatted = formatInvoiceFields(extractInvoiceFields(text));
    if (!formatted) {
      await showHUD("No invoice fields found in clipboard text");
      return;
    }
    await Clipboard.copy(formatted);
    const count = formatted.split("\n").length;
    await showHUD(`Invoice fields extracted: ${count} copied`);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    try {
      await showHUD(`Failed to extract invoice fields: ${message}`);
    } catch {
      // HUD itself failed; nothing else can surface the error in a no-view command.
    }
  }
}
