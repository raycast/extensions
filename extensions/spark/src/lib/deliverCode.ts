import { Clipboard, closeMainWindow, getPreferenceValues, PopToRootType, showHUD } from "@raycast/api";
import { sparkJSON } from "./spark";
import { CODE_SEARCH_ARGS, CodeMatch, recentCodes } from "./codes";
import { EmailsResult, EmailSummary, ThreadResult } from "./types";

export type CodeDelivery = "paste" | "copy";

export function preferredDelivery(): CodeDelivery {
  return getPreferenceValues<Preferences>().codeAction === "copy" ? "copy" : "paste";
}

export async function findCodes(): Promise<CodeMatch[]> {
  const result = await sparkJSON<EmailsResult>(CODE_SEARCH_ARGS);
  return recentCodes(result.emails, bodyOf);
}

/// The body of the listed message itself, not of the latest one in its thread.
async function bodyOf(email: EmailSummary): Promise<string | undefined> {
  const thread = await sparkJSON<ThreadResult>(["thread", String(email.id)]);
  return thread.messages.find((message) => message.id === email.id)?.body;
}

export async function deliverCode(code: string, how: CodeDelivery): Promise<void> {
  if (how === "paste") {
    // The frontmost app gets focus back only once Raycast's window is gone.
    await closeMainWindow({ clearRootSearch: true, popToRootType: PopToRootType.Immediate });
    await Clipboard.paste(code);
  } else {
    // Concealed keeps one-time codes out of Raycast's clipboard history.
    await Clipboard.copy(code, { concealed: true });
    await showHUD(`Copied ${code}`);
  }
}
