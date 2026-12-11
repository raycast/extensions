import { Action, ActionPanel, Icon, Image, launchCommand, LaunchType, Widget } from "@raycast/api";
import { ReactNode, useEffect, useRef } from "react";
import { describeTupleError } from "./empty-state";
import { useTupleJson } from "./hooks";
import { Contact } from "./types";

/**
 * Contacts' avatars by email. Calls and recordings name people without their pictures, so widgets
 * look them up here. Unknown people get a person glyph.
 */
export function useAvatars() {
  const contacts = useTupleJson<Contact[] | null>(["contacts", "list"]);
  const urls = new Map((contacts.data ?? []).map((contact) => [contact.email, contact.avatar_url]));
  const avatar = (email: string | undefined): Image.ImageLike => {
    const url = email ? urls.get(email) : undefined;
    return url ? { source: url, mask: Image.Mask.Circle, fallback: Icon.PersonCircle } : Icon.PersonCircle;
  };
  return { avatar, isLoading: firstLoad(contacts) };
}

/**
 * Raycast keeps a widget running only while its card is on screen, so polling here keeps a visible
 * card live without a background interval that short. The interval stops with the widget.
 */
export function useRefreshWhileVisible(revalidate: () => void, intervalMs: number) {
  const latest = useRef(revalidate);
  latest.current = revalidate;
  useEffect(() => {
    const timer = setInterval(() => latest.current(), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);
}

/**
 * Loading only until the first result or error. Polling revalidations keep the last complete card
 * instead of putting it back into a loading state every few seconds.
 */
export function firstLoad(query: { isLoading: boolean; data?: unknown; error?: Error }): boolean {
  return query.isLoading && query.data === undefined && query.error === undefined;
}

/** The empty state and card actions for a failed read, with the same copy the commands show. */
export function errorCard(error: Error, retry: () => void): { emptyState: ReactNode; actions: ReactNode } {
  const { title, description, actions } = describeTupleError(error);
  return {
    emptyState: <Widget.EmptyState title={title} subtitle={description} />,
    actions: (
      <ActionPanel>{actions(<Action title="Try Again" icon={Icon.ArrowClockwise} onAction={retry} />)}</ActionPanel>
    ),
  };
}

/** Open one of this extension's commands from a widget action. */
export function launch(name: string, context?: Record<string, string>) {
  return launchCommand({ name, type: LaunchType.UserInitiated, context });
}
