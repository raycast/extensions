import {
  Action,
  ActionPanel,
  Icon,
  launchCommand,
  LaunchType,
  openExtensionPreferences,
} from "@raycast/api";
import type { ReactNode } from "react";
import type { PostStatus } from "./bear-api";

export type PostLaunchContext = {
  filter: PostStatus | "all";
  editUid?: string;
};

export function browsePosts(context: PostLaunchContext) {
  return launchCommand({
    name: "browse-posts",
    type: LaunchType.UserInitiated,
    context,
  });
}

export function WidgetActions({
  error,
  onRefresh,
  children,
}: {
  error?: Error;
  onRefresh: () => void;
  children: ReactNode;
}) {
  return (
    <ActionPanel>
      {error ? (
        <Action
          title="Retry"
          icon={Icon.RotateClockwise}
          onAction={onRefresh}
        />
      ) : (
        children
      )}
      <Action
        title="Create Post"
        icon={Icon.Plus}
        onAction={() =>
          launchCommand({
            name: "create-draft",
            type: LaunchType.UserInitiated,
          })
        }
      />
      {error ? (
        <Action
          title="Open Extension Preferences"
          icon={Icon.Gear}
          onAction={openExtensionPreferences}
        />
      ) : (
        <Action
          title="Refresh"
          icon={Icon.RotateClockwise}
          onAction={onRefresh}
        />
      )}
    </ActionPanel>
  );
}
