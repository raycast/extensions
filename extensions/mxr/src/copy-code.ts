import { Clipboard, showHUD } from "@raycast/api";
import { BridgeError, resetSessionTarget } from "./bridge/client";
import { codeSender, getFreshCodes } from "./bridge/mail";
import { message } from "./components/previewed";
import { when } from "./components/time";

export default async function CopyLatestCode() {
  resetSessionTarget();
  try {
    await showHUD("Looking for a code…");
    const codes = await getFreshCodes();
    const latest = codes.find((code) => code.current);
    if (!latest) {
      const last = codes[0];
      await showHUD(
        last
          ? `No current code. The last, from ${codeSender(last)}, expired ${when(last.expires_at)}`
          : "No one-time code in your mail today",
      );
      return;
    }
    await Clipboard.copy(latest.code, { concealed: true });
    await showHUD(`Copied code from ${codeSender(latest)}`);
  } catch (failure) {
    await showHUD(
      failure instanceof BridgeError && failure.status === 404 && !failure.remote
        ? "Update mxr to the latest version to refresh mail and copy codes"
        : message(failure),
    );
  }
}
