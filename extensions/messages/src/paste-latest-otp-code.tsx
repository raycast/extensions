import { homedir } from "os";
import { resolve } from "path";

import {
  Clipboard,
  closeMainWindow,
  environment,
  getPreferenceValues,
  open,
  showHUD,
  showToast,
  Toast,
} from "@raycast/api";
import { executeSQL, runAppleScript, showFailureToast } from "@raycast/utils";

import { decodeMessageBody, findLatestOTP } from "./helpers";

const DB_PATH = resolve(homedir(), "Library/Messages/chat.db");
const NUMBER_OF_MINUTES = 15;
// Seconds between the Unix epoch and the Apple epoch (2001-01-01) used by chat.db
const APPLE_EPOCH_OFFSET = 978307200;

type PasteMethod = "paste" | "type" | "copy";

type OTPQueryRow = {
  body: string | null;
  text: string | null;
  sender: string | null;
};

// Types the code one character at a time so it works on fields that block paste
// or split the code into one input per digit.
const TYPE_KEYSTROKES_SCRIPT = `
on run argv
  set theCode to item 1 of argv
  tell application "System Events"
    repeat with theChar in characters of theCode
      keystroke (theChar as text)
      delay 0.05
    end repeat
  end tell
end run
`;

export default async function Command() {
  const { pasteMethod = "paste" } = getPreferenceValues<{ pasteMethod?: PasteMethod }>();

  let messages: OTPQueryRow[];
  try {
    const minutesAgo = new Date(Date.now() - NUMBER_OF_MINUTES * 60 * 1000);
    const appleTimestamp = Math.floor(minutesAgo.getTime() / 1000) - APPLE_EPOCH_OFFSET;

    // No service filter: SMS, RCS and iMessage rows all live in the message table.
    const query = `
      SELECT
        hex(message.attributedBody) AS body,
        message.text AS text,
        handle.id AS sender
      FROM
        message
        LEFT JOIN handle ON message.handle_id = handle."ROWID"
      WHERE
        message.date / 1000000000 > ${appleTimestamp}
      ORDER BY
        message.date DESC
      LIMIT 50;
    `;

    messages = await executeSQL<OTPQueryRow>(DB_PATH, query);
  } catch (error) {
    if (error instanceof Error && error.name === "PermissionError") {
      await showToast({
        style: Toast.Style.Failure,
        title: "Failed to read messages",
        message: "Raycast needs full disk access.",
        primaryAction: {
          title: "Open System Settings → Privacy",
          onAction: async (toast) => {
            await open("x-apple.systempreferences:com.apple.preference.security?Privacy_AllFiles");
            toast.hide();
          },
        },
      });
      return;
    }

    await showFailureToast(error, { title: "Failed to read messages" });
    return;
  }

  if (environment.isDevelopment) {
    for (const message of messages) {
      console.log(`[OTP] ${message.sender ?? "unknown sender"}:`, decodeMessageBody(message.body, message.text));
    }
  }

  if (messages.length === 0) {
    await showToast({
      style: Toast.Style.Failure,
      title: `No messages in the last ${NUMBER_OF_MINUTES} minutes`,
    });
    return;
  }

  const result = findLatestOTP(messages);
  if (!result) {
    const latestSender = messages[0].sender ?? "unknown sender";
    await showToast({
      style: Toast.Style.Failure,
      title: "No OTP code found",
      message: `Checked ${messages.length} recent message${messages.length === 1 ? "" : "s"}, latest from ${latestSender}`,
    });
    return;
  }

  const { otp } = result;
  let copied = false;
  try {
    await Clipboard.copy(otp);
    copied = true;

    if (pasteMethod === "copy") {
      await showHUD(`Copied ${otp}`);
    } else if (pasteMethod === "type") {
      await closeMainWindow();
      await runAppleScript(TYPE_KEYSTROKES_SCRIPT, [otp]);
      await showHUD(`Typed ${otp}`);
    } else {
      await Clipboard.paste(otp);
      await showHUD(`Pasted ${otp}`);
    }
  } catch (error) {
    const action = pasteMethod === "type" ? "type" : "paste";
    await showFailureToast(error, {
      title: copied ? `Copied ${otp}, but couldn't ${action} it` : "Failed to copy OTP code",
    });
  }
}
