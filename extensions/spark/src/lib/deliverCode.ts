import { Clipboard, closeMainWindow, getPreferenceValues, PopToRootType, showHUD } from "@raycast/api";
import { sparkJSON } from "./spark";
import { CODE_SEARCH_ARGS, CodeMatch, recentCodes } from "./codes";
import { EmailsResult } from "./types";

export type CodeDelivery = "paste" | "copy";

export function preferredDelivery(): CodeDelivery {
  return getPreferenceValues<Preferences>().codeAction === "copy" ? "copy" : "paste";
}

export async function findCodes(): Promise<CodeMatch[]> {
  const result = await sparkJSON<EmailsResult>(CODE_SEARCH_ARGS);
  return recentCodes(result.emails);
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
