import {
  Action,
  ActionPanel,
  Icon,
  LaunchProps,
  List,
  closeMainWindow,
  getPreferenceValues,
  popToRoot,
} from "@raycast/api";
import { OAuthService, withAccessToken, showFailureToast } from "@raycast/utils";
import { useEffect, useRef, useState } from "react";
import {
  ClearStatusAction,
  CopyDeeplinkPresetAction,
  CreateQuicklinkPresetAction,
  CreateStatusPresetAction,
  DeleteStatusPresetAction,
  EditStatusPresetAction,
  SetCustomStatusAction,
  SetStatusAction,
  SetStatusWithAIAction,
  SetStatusWithDuration,
} from "./actions";
import { getTitleForDuration } from "./durations";
import { getEmojiForCode } from "./emojis";
import { usePresets } from "./presets";
import { ManageWorkspaces } from "./manage-workspaces";
import { CommandLinkParams, SlackWorkspace } from "./types";
import { useSlackWorkspaces } from "./slack";
import {
  getStatusIcon,
  getStatusSubtitle,
  getStatusTitle,
  getStatusPausedNotifications,
  setStatusToPreset,
} from "./utils";

const preferences: Preferences = getPreferenceValues();

const slackAuth = OAuthService.slack({
  scope: "emoji:read users.profile:write users.profile:read dnd:write dnd:read",
  personalAccessToken: preferences.accessToken,
});

function accessories(isPaused: boolean) {
  return isPaused ? [{ icon: Icon.BellDisabled, tooltip: "Notifications Paused" }] : [];
}

function workspaceAccessories(workspace: SlackWorkspace) {
  if (workspace.error) {
    return [{ icon: Icon.Warning, tooltip: workspace.error }, { tag: workspace.name }];
  }
  return [
    ...accessories(!!getStatusPausedNotifications(workspace.dnd)),
    ...(workspace.enabled ? [] : [{ icon: Icon.Circle, tooltip: "Skipped when setting a status" }]),
    { tag: workspace.name },
  ];
}

function ManageWorkspacesAction(props: { primaryName: string; revalidate: () => Promise<unknown> }) {
  return (
    <Action.Push
      title="Manage Workspaces"
      icon={Icon.TwoPeople}
      shortcut={{ modifiers: ["cmd", "shift"], key: "w" }}
      target={<ManageWorkspaces primaryName={props.primaryName} onChange={props.revalidate} />}
    />
  );
}

function StatusList(props: LaunchProps<{ launchContext: CommandLinkParams }>) {
  const [searchText, setSearchText] = useState<string>();
  const { isLoading, data, mutate, revalidate } = useSlackWorkspaces(slackAuth);
  const workspaces = data?.workspaces ?? [];
  const primary = workspaces.find((workspace) => workspace.isPrimary);
  const isMultiWorkspace = workspaces.length > 1;
  const [presets, setPresets] = usePresets();
  const didLaunchPreset = useRef(false);
  const slack = { workspaces, mutate };
  const manageAction = (
    <ManageWorkspacesAction primaryName={primary?.name ?? "Main Workspace"} revalidate={revalidate} />
  );

  useEffect(() => {
    (async () => {
      // Wait for the workspaces, so the preset is applied to every selected one.
      if (props.launchContext?.presetId && data && !didLaunchPreset.current) {
        didLaunchPreset.current = true;
        const presetId = props.launchContext.presetId;
        const presetToLaunch = presets.find((p) => p.id === presetId);

        if (!presetToLaunch) {
          console.error("No preset found with id: ", presetId);
          showFailureToast(
            new Error("This preset no longer exists. Pick one from the list or update your quicklink."),
            {
              title: "Preset not found",
            },
          );
        } else {
          await setStatusToPreset({ preset: presetToLaunch, ...slack });
          popToRoot();
          closeMainWindow();
        }
      }
    })();
  }, [data]);

  return (
    <List isLoading={isLoading} onSearchTextChange={setSearchText} filtering>
      <List.EmptyView
        icon={Icon.Stars}
        title={searchText ? `Set status to '${searchText}'` : undefined}
        description="Raycast AI picks the best emoji, text and duration for your status"
        actions={
          <ActionPanel>{searchText && <SetStatusWithAIAction statusText={searchText} {...slack} />}</ActionPanel>
        }
      />
      <List.Section title={isMultiWorkspace ? "Current Statuses" : "Current Status"}>
        {workspaces.map((workspace) => (
          <List.Item
            key={workspace.id}
            keywords={[workspace.name]}
            icon={workspace.error ? Icon.Warning : getStatusIcon(workspace.profile)}
            title={workspace.error ? "Could not load status" : getStatusTitle(workspace.profile)}
            subtitle={workspace.error ?? getStatusSubtitle(workspace.profile)}
            accessories={
              isMultiWorkspace
                ? workspaceAccessories(workspace)
                : accessories(!!getStatusPausedNotifications(workspace.dnd))
            }
            actions={
              <ActionPanel>
                {workspaces.some((item) => item.enabled && item.profile?.status_text) ? (
                  <ClearStatusAction {...slack} />
                ) : (
                  <SetCustomStatusAction {...slack} />
                )}
                <CreateStatusPresetAction onCreate={(newPreset) => setPresets([...presets, newPreset])} />
                {manageAction}
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
      <List.Section title="Presets">
        {presets.map((preset) => (
          <List.Item
            key={JSON.stringify(preset)}
            icon={getEmojiForCode(preset.emojiCode)}
            title={preset.title}
            subtitle={getTitleForDuration(preset.defaultDuration)}
            accessories={accessories(preset.pauseNotifications)}
            actions={
              <ActionPanel>
                <ActionPanel.Section>
                  <SetStatusAction preset={preset} {...slack} />
                  <SetStatusWithDuration preset={preset} {...slack} />
                </ActionPanel.Section>
                <ActionPanel.Section>
                  <EditStatusPresetAction
                    preset={preset}
                    onEdit={(editedPreset) => {
                      setPresets(presets.map((p) => (p === preset ? editedPreset : p)));
                    }}
                  />
                  <CreateQuicklinkPresetAction preset={preset} />
                  <CopyDeeplinkPresetAction preset={preset} />
                  <DeleteStatusPresetAction onDelete={() => setPresets(presets.filter((p) => p !== preset))} />
                </ActionPanel.Section>
                <ActionPanel.Section>
                  <CreateStatusPresetAction onCreate={(newPreset) => setPresets([...presets, newPreset])} />
                  <SetCustomStatusAction {...slack} />
                  <ClearStatusAction {...slack} />
                  {manageAction}
                </ActionPanel.Section>
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
    </List>
  );
}

export default withAccessToken(slackAuth)(StatusList);
