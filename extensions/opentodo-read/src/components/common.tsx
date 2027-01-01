import {
  Action,
  ActionPanel,
  Alert,
  confirmAlert,
  Icon,
  Keyboard,
  List,
  openExtensionPreferences,
  showToast,
  Toast,
} from "@raycast/api";
import { useRef, useState, type ReactNode } from "react";
import { errorMessage } from "../lib/http";

/** Runs an action with a toast for its progress, its success and its failure. */
export async function run<T>(title: string, action: () => Promise<T>, done?: string | ((result: T) => string)) {
  const toast = await showToast({ style: Toast.Style.Animated, title });
  try {
    const result = await action();
    toast.style = Toast.Style.Success;
    toast.title = typeof done === "function" ? done(result) : (done ?? "Done");
    return { ok: true as const, result, toast };
  } catch (error) {
    toast.style = Toast.Style.Failure;
    toast.title = "Something went wrong";
    toast.message = errorMessage(error);
    return { ok: false as const, toast };
  }
}

/** Runs one submit at a time, so that pressing Enter twice does not create something twice. */
export function useSubmit(): [boolean, (action: () => Promise<unknown>) => Promise<void>] {
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  async function submit(action: () => Promise<unknown>) {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    try {
      await action();
    } finally {
      running.current = false;
      setBusy(false);
    }
  }
  return [busy, submit];
}

/** The fields of a form that the person changed: the others may have a newer value on the server. */
export const changed = <T extends Record<string, string>>(values: T, before: { [K in keyof T]?: string }) =>
  Object.fromEntries(Object.entries(values).filter(([key, value]) => value !== (before[key] ?? ""))) as Partial<T>;

/** A shortcut with ⌘ on macOS and Ctrl on Windows. */
export const shortcut = (key: Keyboard.KeyEquivalent, shift = false): Keyboard.Shortcut => ({
  macOS: { modifiers: shift ? ["cmd", "shift"] : ["cmd"], key },
  Windows: { modifiers: shift ? ["ctrl", "shift"] : ["ctrl"], key },
});

export const confirm = (title: string, message: string, actionTitle: string) =>
  confirmAlert({
    title,
    message,
    primaryAction: { title: actionTitle, style: Alert.ActionStyle.Destructive },
  });

export function PreferencesAction() {
  return <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />;
}

/** What an empty list shows: the error if there is one. */
export function Empty(props: { error?: Error; title: string; description?: string; children?: ReactNode }) {
  return (
    <List.EmptyView
      icon={props.error ? Icon.Warning : Icon.Tray}
      title={props.error ? "Could Not Load" : props.title}
      description={props.error ? errorMessage(props.error) : props.description}
      actions={
        <ActionPanel>
          {props.children}
          <PreferencesAction />
        </ActionPanel>
      }
    />
  );
}
