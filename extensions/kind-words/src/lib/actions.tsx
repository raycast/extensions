import {
  Action,
  Clipboard,
  closeMainWindow,
  getPreferenceValues,
  Icon,
  popToRoot,
  PopToRootType,
  showHUD,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useRef } from "react";

function prefersCopy(): boolean {
  return getPreferenceValues<Preferences>().primaryAction === "copy";
}

interface SendActionsProps {
  text: string;
  /** Called once the text is out. Best effort: a failure here never counts against the send. */
  onSent?: () => void | Promise<unknown>;
}

const ignoreFailure = (task: () => unknown) =>
  Promise.resolve()
    .then(task)
    .catch(() => undefined);

/** Paste and Copy, in the order the Primary Action preference asks for. */
export function SendActions({ text, onSent }: SendActionsProps) {
  const sent = () => ignoreFailure(() => onSent?.());
  const paste = <Action.Paste key="paste" content={text} onPaste={sent} />;
  const copy = <Action.CopyToClipboard key="copy" content={text} onCopy={sent} />;
  return <>{prefersCopy() ? [copy, paste] : [paste, copy]}</>;
}

interface FormSendActionsProps extends SendActionsProps {
  /** When set, sending is blocked and this message is shown instead (e.g. an unfilled blank). */
  blockedReason?: string;
  /** Goes back one view after sending, instead of to root. */
  returnAfterSend?: boolean;
}

/**
 * Paste and Copy for forms. A valid send is a SubmitForm action because only a submit clears a form's saved draft;
 * otherwise a note you already sent would come back the next time you open the command. A blocked send is a plain
 * action, so pressing ↵ too early doesn't count as a submit and the draft survives.
 */
export function FormSendActions({ text, onSent, blockedReason, returnAfterSend }: FormSendActionsProps) {
  const { pop } = useNavigation();
  const isSending = useRef(false);
  if (blockedReason) {
    const block = () => showToast({ style: Toast.Style.Failure, title: "Not ready to send", message: blockedReason });
    const paste = <Action key="paste" title="Paste in Active App" icon={Icon.AppWindow} onAction={block} />;
    const copy = <Action key="copy" title="Copy to Clipboard" icon={Icon.Clipboard} onAction={block} />;
    return <>{prefersCopy() ? [copy, paste] : [paste, copy]}</>;
  }

  /** Shows a message over the app in front and leaves the form where it is. */
  const tell = (message: string) => ignoreFailure(() => showHUD(message, { popToRootType: PopToRootType.Suspended }));

  async function copy(): Promise<boolean> {
    try {
      await Clipboard.copy(text);
    } catch (error) {
      await showFailureToast(error, { title: "Couldn't copy" });
      return false;
    }
    await tell("Copied to Clipboard");
    return true;
  }

  async function paste(): Promise<boolean> {
    try {
      await closeMainWindow({ popToRootType: PopToRootType.Suspended });
      await Clipboard.paste(text);
      return true;
    } catch {
      try {
        await Clipboard.copy(text);
      } catch {
        await tell("Couldn't paste or copy. It's still open in Raycast.");
        return false;
      }
      await tell("Couldn't paste, so it's on your clipboard");
      return true;
    }
  }

  /** The form closes only once the text is out. A failed send leaves it open and tells Raycast the submit failed. */
  async function send(deliver: () => Promise<boolean>): Promise<boolean> {
    if (isSending.current) return false;
    isSending.current = true;
    try {
      if (!(await deliver())) return false;
      await ignoreFailure(() => onSent?.());
      await ignoreFailure(() => (returnAfterSend ? pop() : popToRoot()));
      return true;
    } finally {
      isSending.current = false;
    }
  }

  const pasteAction = (
    <Action.SubmitForm key="paste" title="Paste in Active App" icon={Icon.AppWindow} onSubmit={() => send(paste)} />
  );
  const copyAction = (
    <Action.SubmitForm key="copy" title="Copy to Clipboard" icon={Icon.Clipboard} onSubmit={() => send(copy)} />
  );
  return <>{prefersCopy() ? [copyAction, pasteAction] : [pasteAction, copyAction]}</>;
}
