import { Action, Icon, Image, LaunchType, launchCommand } from "@raycast/api";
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

export function OpenEventMapAction({ map }: { map: string }) {
  const found = findMap(map);
  return found ? <Action.OpenInBrowser title="Open Map" icon={Icon.Map} url={MetaForgeUrl.map(found.slug)} /> : null;
}
