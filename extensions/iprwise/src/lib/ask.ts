import { getPreferenceValues } from "@raycast/api";
import { KeyNeeded, runTool } from "./client";
import { answerText } from "./core";

/** Every request of the extension goes through here. The key is sent only when the tool needs one. */
export function ask(tool: string, input: object) {
  return runTool(tool, input, { key: getPreferenceValues<Preferences>().apiKey?.trim() });
}

/** What went wrong, for the person. */
export function messageOf(err: unknown) {
  const message = err instanceof Error ? err.message : String(err);
  return err instanceof KeyNeeded
    ? `${message}\nPaste the key into the preferences of this extension, then try again.`
    : message;
}

/** The answer for an AI tool: the text that the commands show. */
export async function askForModel(tool: string, input: object) {
  try {
    return answerText(await ask(tool, input));
  } catch (err) {
    // As text, because the documentation does not say what the model sees of an error.
    return `The tool did not run: ${messageOf(err)}\nTell the user; do not answer from memory.`;
  }
}
