import {
  Action,
  ActionPanel,
  Alert,
  Clipboard,
  Form,
  Icon,
  Keyboard,
  List,
  Toast,
  confirmAlert,
  open,
  showToast,
  useNavigation,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { useState } from "react";
import { WebClient } from "@slack/web-api";
import { useSlack } from "./slack";
import {
  AdditionalWorkspace,
  PRIMARY_WORKSPACE_ID,
  SLACK_APPS_URL,
  SLACK_APP_MANIFEST,
  isWorkspaceEnabled,
  loadAdditionalWorkspaces,
  loadDisabledWorkspaceIds,
  removeAdditionalWorkspace,
  saveAdditionalWorkspace,
  setWorkspaceEnabled,
  verifyToken,
} from "./workspaces";

async function createSlackApp() {
  try {
    await Clipboard.copy(SLACK_APP_MANIFEST);
    await open(SLACK_APPS_URL);
    await showToast({
      style: Toast.Style.Success,
      title: "Copied app manifest",
      message: "Paste it in Slack, then copy the User token",
    });
  } catch (error) {
    await showFailureToast(error, { title: "Could not open Slack" });
  }
}

async function addWorkspace(token: string, primary: WebClient): Promise<boolean> {
  const toast = await showToast({ style: Toast.Style.Animated, title: "Checking token…" });
  try {
    const workspace = await verifyToken(token, primary);
    await saveAdditionalWorkspace(workspace);
    toast.style = Toast.Style.Success;
    toast.title = `Added ${workspace.name}`;
    return true;
  } catch (error) {
    toast.style = Toast.Style.Failure;
    toast.title = "Token not accepted";
    toast.message = error instanceof Error ? error.message : String(error);
    return false;
  }
}

const createSlackAppAction = (
  <Action
    title="Create Slack App"
    icon={Icon.Globe}
    shortcut={Keyboard.Shortcut.Common.New}
    onAction={createSlackApp}
  />
);

function AddWorkspaceForm(props: { onAdded: () => Promise<void> }) {
  const { pop } = useNavigation();
  const slack = useSlack();
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function submit(values: { token: string }) {
    setIsSubmitting(true);
    if (await addWorkspace(values.token, slack)) {
      await props.onAdded();
      pop();
    } else {
      setIsSubmitting(false);
    }
  }

  return (
    <Form
      navigationTitle="Add Workspace"
      isLoading={isSubmitting}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Add Workspace" icon={Icon.Plus} onSubmit={submit} />
          {createSlackAppAction}
        </ActionPanel>
      }
    >
      <Form.Description
        title="Step 1"
        text="Press ⌘⇧↩ (Create Slack App). This copies the app manifest and opens Slack in your browser."
      />
      <Form.Description
        title="Step 2"
        text="In Slack, choose “Paste a manifest”, select the workspace you want to add, paste the manifest, then click “Create and Install” and “Allow”."
      />
      <Form.Description title="Step 3" text="Under “Your app credentials”, copy the “User token” (xoxp-…)." />
      <Form.Description
        title="Step 4"
        text="Paste it below. Or open Manage Workspaces again and choose Add Workspace: a token in your clipboard is added right away."
      />
      <Form.PasswordField id="token" title="User Token" placeholder="xoxp-…" />
    </Form>
  );
}

async function loadSettings() {
  const [additional, disabledIds] = await Promise.all([loadAdditionalWorkspaces(), loadDisabledWorkspaceIds()]);
  return { additional, disabledIds };
}

export function ManageWorkspaces(props: { primaryName: string; onChange: () => Promise<unknown> }) {
  const { push } = useNavigation();
  const slack = useSlack();
  const { data, isLoading, error, revalidate } = usePromise(loadSettings, [], {
    failureToastOptions: { title: "Could not load workspaces" },
  });

  async function changed() {
    await revalidate();
    await props.onChange();
  }

  if (error && !data) {
    return (
      <List isLoading={isLoading} navigationTitle="Manage Workspaces">
        <List.EmptyView
          icon={Icon.Warning}
          title="Could Not Load Workspaces"
          description={error.message}
          actions={
            <ActionPanel>
              <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={revalidate} />
            </ActionPanel>
          }
        />
      </List>
    );
  }

  const additional = data?.additional ?? [];
  const disabledIds = data?.disabledIds ?? [];
  const workspaces = [
    { id: PRIMARY_WORKSPACE_ID, name: props.primaryName, subtitle: "Main workspace", additional: undefined },
    ...additional.map((workspace) => ({
      id: workspace.teamId,
      name: workspace.name,
      subtitle: workspace.user,
      additional: workspace,
    })),
  ];
  const enabledCount = workspaces.filter((workspace) =>
    isWorkspaceEnabled(workspace.id, disabledIds, additional.length),
  ).length;

  async function toggle(id: string, name: string, enable: boolean) {
    if (!enable && enabledCount <= 1) {
      await showToast({ style: Toast.Style.Failure, title: "Keep at least one workspace selected" });
      return;
    }
    try {
      await setWorkspaceEnabled(id, enable);
      await changed();
      await showToast({
        style: Toast.Style.Success,
        title: enable ? `${name} gets status updates` : `${name} is skipped`,
      });
    } catch (error) {
      await showFailureToast(error, { title: `Could not update ${name}` });
    }
  }

  async function remove(workspace: AdditionalWorkspace) {
    const confirmed = await confirmAlert({
      icon: Icon.Trash,
      title: `Remove ${workspace.name}?`,
      message: "This deletes the token from Raycast. The app stays installed in Slack.",
      primaryAction: { title: "Remove", style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) {
      return;
    }
    try {
      await removeAdditionalWorkspace(workspace.teamId);
      await changed();
      await showToast({ style: Toast.Style.Success, title: `Removed ${workspace.name}` });
    } catch (error) {
      await showFailureToast(error, { title: `Could not remove ${workspace.name}` });
    }
  }

  // Creating the Slack app takes a while and Raycast may return to root search meanwhile.
  // So a token that's already in the clipboard is added directly, without going through the form again.
  async function addFromClipboardOrForm() {
    const clipboard = (await Clipboard.readText())?.trim();
    if (clipboard?.startsWith("xoxp-") && (await addWorkspace(clipboard, slack))) {
      await changed();
      return;
    }
    push(<AddWorkspaceForm onAdded={changed} />);
  }

  const addAction = <Action title="Add Workspace" icon={Icon.Plus} onAction={addFromClipboardOrForm} />;

  return (
    <List isLoading={isLoading} navigationTitle="Manage Workspaces" searchBarPlaceholder="Search workspaces…">
      {workspaces.map((workspace) => {
        const enabled = isWorkspaceEnabled(workspace.id, disabledIds, additional.length);
        return (
          <List.Item
            key={workspace.id}
            icon={enabled ? Icon.CheckCircle : Icon.Circle}
            title={workspace.name}
            subtitle={workspace.subtitle}
            accessories={[{ text: enabled ? "Gets status updates" : "Skipped" }]}
            actions={
              <ActionPanel>
                {additional.length > 0 && (
                  <Action
                    title={enabled ? "Skip Workspace" : "Send Status Updates"}
                    icon={enabled ? Icon.Circle : Icon.CheckCircle}
                    onAction={() => toggle(workspace.id, workspace.name, !enabled)}
                  />
                )}
                {addAction}
                {createSlackAppAction}
                {workspace.additional && (
                  <Action
                    title="Remove Workspace"
                    icon={Icon.Trash}
                    style={Action.Style.Destructive}
                    shortcut={Keyboard.Shortcut.Common.Remove}
                    onAction={() => workspace.additional && remove(workspace.additional)}
                  />
                )}
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}
