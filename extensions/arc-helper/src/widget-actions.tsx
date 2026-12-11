import { Action, ActionPanel, Icon, Image, LaunchType, launchCommand } from "@raycast/api";
import { ReactNode } from "react";
import { MetaForgeUrl } from "./api";
import { findMap } from "./maps";

/** Opens one of the extension's commands. Widgets can't push views, so this is how a card leads to the full list. */
export function OpenCommandAction({
  title,
  command,
  icon,
}: {
  title: string;
  command: string;
  icon?: Image.ImageLike;
}) {
  return (
    <Action
      title={title}
      icon={icon ?? Icon.AppWindowList}
      onAction={() => launchCommand({ name: command, type: LaunchType.UserInitiated })}
    />
  );
}

/**
 * A card's own actions: opening its command, and reloading its data. Background refreshes don't run while the card is
 * shown, so after a failed load Retry comes first, making it the action a click on the card runs.
 */
export function CardActions({ open, onRetry, failed }: { open: ReactNode; onRetry: () => void; failed: boolean }) {
  const retry = <Action title={failed ? "Retry" : "Refresh"} icon={Icon.ArrowClockwise} onAction={onRetry} />;
  return (
    <ActionPanel>
      {failed && retry}
      {open}
      {!failed && retry}
    </ActionPanel>
  );
}

export const RETRY_HINT = "Click to retry.";

export function OpenEventMapAction({ map }: { map: string }) {
  const found = findMap(map);
  return found ? <Action.OpenInBrowser title="Open Map" icon={Icon.Map} url={MetaForgeUrl.map(found.slug)} /> : null;
}
