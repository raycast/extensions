import {
  Action,
  ActionPanel,
  Alert,
  Color,
  Icon,
  Keyboard,
  List,
  Toast,
  confirmAlert,
  open,
  openExtensionPreferences,
  showToast,
} from "@raycast/api";
import { useEffect } from "react";
import { ServeraError } from "./api";
import type { ServiceRow, Tone } from "./model";

export const toneColor: Record<Tone, Color> = {
  success: Color.Green,
  warning: Color.Orange,
  danger: Color.Red,
  neutral: Color.SecondaryText,
};

export function serviceIcon({ kind, template }: Pick<ServiceRow, "kind" | "template">): Icon {
  if (kind === "database") return Icon.Coin;
  if (kind === "bucket" || template === "bucket") return Icon.Box;
  if (kind === "function") return Icon.Code;
  return Icon.Globe;
}

/** ⌘ on a Mac and Ctrl on Windows, with Shift for what changes something. */
export const shortcut = (key: Keyboard.KeyEquivalent, shift = false): Keyboard.Shortcut => ({
  macOS: { modifiers: shift ? ["cmd", "shift"] : ["cmd"], key },
  Windows: { modifiers: shift ? ["ctrl", "shift"] : ["ctrl"], key },
});

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

export async function showError(title: string, error: unknown) {
  const approval = error instanceof ServeraError ? error.approvalUrl : undefined;
  await showToast({
    style: Toast.Style.Failure,
    title,
    message: messageOf(error),
    primaryAction: approval ? { title: "Open the Request", onAction: () => open(approval) } : undefined,
  });
}

/** Asks first, says how it goes, and reads the list again whether it went well or not. */
export async function act(options: {
  question: string;
  message: string;
  button: string;
  destructive?: boolean;
  doing: string;
  done: string;
  run: () => Promise<unknown>;
  reload: () => void;
}) {
  const yes = await confirmAlert({
    title: options.question,
    message: options.message,
    primaryAction: {
      title: options.button,
      style: options.destructive ? Alert.ActionStyle.Destructive : Alert.ActionStyle.Default,
    },
  });
  if (!yes) return;
  const toast = await showToast({ style: Toast.Style.Animated, title: options.doing });
  try {
    await options.run();
    toast.style = Toast.Style.Success;
    toast.title = options.done;
  } catch (error) {
    await showError(`Could not ${options.button.toLowerCase()}`, error);
  } finally {
    options.reload();
  }
}

/** Reads again every few seconds while something is on its way. */
export function useReloadWhile(busy: boolean, reload: () => void) {
  useEffect(() => {
    if (!busy) return;
    const timer = setInterval(reload, 5000);
    return () => clearInterval(timer);
  }, [busy, reload]);
}

export function ReloadAction({ reload }: { reload: () => void }) {
  return (
    <Action title="Reload" icon={Icon.ArrowClockwise} shortcut={Keyboard.Shortcut.Common.Refresh} onAction={reload} />
  );
}

export function EmptyView({
  error,
  title,
  description,
  reload,
}: {
  error?: Error;
  title: string;
  description?: string;
  reload: () => void;
}) {
  return (
    <List.EmptyView
      icon={error ? Icon.Warning : Icon.MagnifyingGlass}
      title={error ? "Cannot Read From Servera" : title}
      description={error ? error.message : description}
      actions={
        <ActionPanel>
          <ReloadAction reload={reload} />
          <Action title="Open Extension Settings" icon={Icon.Gear} onAction={openExtensionPreferences} />
        </ActionPanel>
      }
    />
  );
}
