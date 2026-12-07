import { getSelectedText, showHUD } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { parseQuickAdd, quickAdd } from "./lib/quick";
import { openSetupIfMissing, showFailure } from "./lib/setup";

const TITLE_LIMIT = 250;

/**
 * One reminder from the selection; several lines become one reminder with notes.
 * A first line too long for a title is shortened there, and the whole selection goes in the notes.
 */
export default async function Command() {
  if (await openSetupIfMissing()) return;
  let text: string;
  try {
    text = (await getSelectedText()).trim();
  } catch (error) {
    await showFailureToast(error, { title: "Select some text first" });
    return;
  }
  const [first, ...rest] = text.split("\n");
  const long = first.length > TITLE_LIMIT;
  const title = long ? `${first.slice(0, TITLE_LIMIT).replace(/\s+\S*$/, "")}…` : first;
  const fields = parseQuickAdd(title);
  try {
    await quickAdd({ ...fields, notes: long ? text : rest.join("\n").trim() || undefined });
    await showHUD(`✓ Added “${fields.title}”`);
  } catch (error) {
    await showFailure("Couldn't add the reminder", error);
  }
}
