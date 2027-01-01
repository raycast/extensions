import {
  Action,
  ActionPanel,
  Color,
  Detail,
  Icon,
  Keyboard,
  List,
  getPreferenceValues,
  openExtensionPreferences,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useState } from "react";
import { accessKey, birdRequest } from "./runtime/auth";
import { route } from "./runtime/catalog";
import { dashboardWorkspaceUrl } from "./runtime/dashboard";
import { client } from "./runtime/oauth";
import { literal, plainText } from "./runtime/review";
import { ChannelChooser } from "./send-message";
import { Messages } from "./runtime/messages";
import { ConnectionAction, needsCredentialRecovery, StatusMetadata } from "./runtime/ui";

function hasInvalidSavedKey(): boolean {
  try {
    accessKey();
    return false;
  } catch {
    return true;
  }
}

export function CheckConnection({
  onChooseMethod,
  navigationTitle,
}: {
  onChooseMethod?: () => void;
  navigationTitle?: string;
}) {
  const { data, isLoading, error, revalidate } = usePromise(() => birdRequest(route("workspace.get")));
  const recoverFirst = needsCredentialRecovery(error) || hasInvalidSavedKey();
  return (
    <Detail
      navigationTitle={navigationTitle}
      isLoading={isLoading}
      markdown={
        error
          ? `# Could Not Connect\n\n${literal(error.message)}`
          : data
            ? `# ${plainText(data.name || "Bird Workspace")}\n\nYour workspace is connected.`
            : "Connecting to Bird…"
      }
      metadata={
        data && !error ? (
          <Detail.Metadata>
            <StatusMetadata title="Connection" value="active" />
            <Detail.Metadata.Label
              title="Workspace"
              text={String(data.name || "Bird Workspace")}
              icon={Icon.Building}
            />
            <Detail.Metadata.Label title="Workspace ID" text={String(data.id || "")} />
          </Detail.Metadata>
        ) : undefined
      }
      actions={
        <ActionPanel>
          {data && !error && (
            <ActionPanel.Section>
              <Action.Push
                title="Send Message"
                icon={Icon.ArrowUp}
                target={<ChannelChooser navigationTitle="Send Message" />}
              />
              <Action.Push
                title="Search Messages"
                icon={Icon.Envelope}
                target={<Messages navigationTitle="Messages" />}
              />
              <Action.Push
                title="Search Templates"
                icon={Icon.Document}
                target={<Messages templates navigationTitle="Templates" />}
              />
            </ActionPanel.Section>
          )}
          <ActionPanel.Section title="Connection">
            {recoverFirst && <ConnectionAction onConnected={revalidate} />}
            <Action
              title="Check Connection"
              icon={Icon.ArrowClockwise}
              shortcut={Keyboard.Shortcut.Common.Refresh}
              onAction={revalidate}
            />
            {!recoverFirst && <ConnectionAction onConnected={revalidate} />}
            <Action title="Open Connection Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
            {Boolean(error && onChooseMethod) && (
              <Action title="Choose Connection Method" icon={Icon.List} onAction={onChooseMethod} />
            )}
          </ActionPanel.Section>
          <Action.OpenInBrowser
            title="Open Dashboard"
            shortcut={Keyboard.Shortcut.Common.Open}
            url={dashboardWorkspaceUrl(data?.id)}
          />
        </ActionPanel>
      }
    />
  );
}

export default function Connection() {
  const [chooseMethod, setChooseMethod] = useState(false);
  const key = Boolean(getPreferenceValues<Preferences>().api_key?.trim());
  const { data: hasSession, isLoading } = usePromise(
    async () => {
      const stored = await client.getTokens();
      return Boolean(stored?.accessToken || stored?.refreshToken);
    },
    [],
    { execute: !key },
  );
  if (key || (hasSession && !chooseMethod)) {
    return <CheckConnection onChooseMethod={!key ? () => setChooseMethod(true) : undefined} />;
  }
  if (isLoading) return <Detail isLoading markdown="" />;
  return (
    <List searchBarPlaceholder="Choose a connection method">
      <List.Section title="Account">
        <List.Item
          title="Connect Workspace"
          subtitle="Sign in and choose a workspace"
          icon={{ source: Icon.Person, tintColor: Color.Blue }}
          actions={
            <ActionPanel>
              <Action.Push title="Connect Workspace" target={<CheckConnection navigationTitle="Bird Connection" />} />
            </ActionPanel>
          }
        />
      </List.Section>
      <List.Section title="Other Options">
        <List.Item
          title="Access Key Settings"
          subtitle="Connect with a workspace access key"
          icon={Icon.Key}
          actions={
            <ActionPanel>
              <Action title="Open Access Key Settings" icon={Icon.Gear} onAction={openExtensionPreferences} />
              <Action.OpenInBrowser title="Access Key Guide" url="https://bird.com/docs/api/authentication" />
            </ActionPanel>
          }
        />
        <List.Item
          title="Create a Bird Account"
          icon={Icon.AddPerson}
          actions={
            <ActionPanel>
              <Action.OpenInBrowser title="Open Bird" url="https://bird.com/dashboard/signup" />
            </ActionPanel>
          }
        />
      </List.Section>
    </List>
  );
}
