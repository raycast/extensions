import {
  Action,
  Clipboard,
  closeMainWindow,
  getFrontmostApplication,
  getPreferenceValues,
  Icon,
  popToRoot,
  PopToRootType,
  showHUD,
  showToast,
  Toast,
} from "@raycast/api";
import { useEffect, useState } from "react";

export function prefersCopy(): boolean {
  return getPreferenceValues<Preferences>().primaryAction === "copy";
}

/** Goes straight before a key in hints: ⌘S on macOS, Ctrl+S on Windows. */
export const MOD = process.platform === "win32" ? "Ctrl+" : "⌘";

interface SendActionsProps {
  text: string;
  /** Called when the text is sent. Best effort: a failure here never stops the send. */
  onSent?: () => void | Promise<unknown>;
}

function recordSend(onSent: SendActionsProps["onSent"]) {
  return Promise.resolve()
    .then(() => onSent?.())
    .catch(() => undefined);
}

/**
 * Paste and Copy, ordered by the user's "Primary action" preference. Whichever comes first is ↵,
 * the other gets Raycast's default secondary shortcut.
 */
export function SendActions({ text, onSent }: SendActionsProps) {
  const paste = <Action.Paste key="paste" content={text} onPaste={() => recordSend(onSent)} />;
  const copy = <Action.CopyToClipboard key="copy" content={text} onCopy={() => recordSend(onSent)} />;
  return <>{prefersCopy() ? [copy, paste] : [paste, copy]}</>;
}

interface FormSendActionsProps extends SendActionsProps {
  /** When set, sending is blocked and this message is shown instead (e.g. an unfilled blank). */
  blockedReason?: string;
}

/**
 * Paste and Copy for forms. A valid send is a SubmitForm action because only a submit clears a form's saved draft;
 * otherwise a note you already sent would come back the next time you open the command. A blocked send is a plain
 * action, so pressing ↵ too early doesn't count as a submit and the draft survives.
 */
export function FormSendActions({ text, onSent, blockedReason }: FormSendActionsProps) {
  const [appName, setAppName] = useState<string>();
  useEffect(() => {
    getFrontmostApplication()
      .then((app) => setAppName(app.name))
      .catch(() => undefined);
  }, []);

  /** A message over the app in front that leaves the form where it is. Best effort, like history. */
  const tell = (message: string) => showHUD(message, { popToRootType: PopToRootType.Suspended }).catch(() => undefined);

  const pasteTitle = appName ? `Paste in ${appName}` : "Paste in Active App";

  if (blockedReason) {
    const block = () => showToast({ style: Toast.Style.Failure, title: "Not ready to send", message: blockedReason });
    const paste = <Action key="paste" title={pasteTitle} icon={Icon.AppWindow} onAction={block} />;
    const copy = <Action key="copy" title="Copy to Clipboard" icon={Icon.Clipboard} onAction={block} />;
    return <>{prefersCopy() ? [copy, paste] : [paste, copy]}</>;
  }

  /**
   * The form goes back to root only once the text is out. A failed send leaves it open and returns false,
   * so Raycast shows that the submit failed.
   */
  async function send(mode: "paste" | "copy"): Promise<boolean> {
    if (mode === "copy") {
      try {
        await Clipboard.copy(text);
      } catch (error) {
        await showToast({
          style: Toast.Style.Failure,
          title: "Couldn't copy",
          message: error instanceof Error ? error.message : String(error),
        });
        return false;
      }
      await recordSend(onSent);
      await showHUD("Copied to Clipboard", { popToRootType: PopToRootType.Immediate });
      return true;
    }
    await closeMainWindow({ popToRootType: PopToRootType.Suspended });
    try {
      await Clipboard.paste(text);
    } catch {
      try {
        await Clipboard.copy(text);
      } catch {
        await tell("Couldn't paste or copy. It's still open in Raycast.");
        return false;
      }
      await tell("Couldn't paste, so it's on your clipboard");
    }
    await recordSend(onSent);
    await popToRoot();
    return true;
  }

  const paste = (
    <Action.SubmitForm key="paste" title={pasteTitle} icon={Icon.AppWindow} onSubmit={() => send("paste")} />
  );
  const copy = (
    <Action.SubmitForm key="copy" title="Copy to Clipboard" icon={Icon.Clipboard} onSubmit={() => send("copy")} />
  );
  return <>{prefersCopy() ? [copy, paste] : [paste, copy]}</>;
}
