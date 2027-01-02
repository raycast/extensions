import {
  Action,
  ActionPanel,
  Alert,
  Clipboard,
  confirmAlert,
  getFrontmostApplication,
  getPreferenceValues,
  Icon,
  Keyboard,
  List,
  showHUD,
  showToast,
  Toast,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useState } from "react";
import { EnvironmentListDropdown, useProjects } from "./components/environments";
import { ErrorView, showError } from "./components/errors";
import { SecretForm } from "./components/secret-form";
import { relic } from "./lib/client";
import { pasteOrCopy } from "./lib/paste";
import type { SecretName, SecretRef } from "./lib/relic";
import { findSelection, groupByFolder, secretReference } from "./lib/selection";

async function copyValue(ref: SecretRef) {
  await showToast({ style: Toast.Style.Animated, title: `Decrypting ${ref.key}` });
  await Clipboard.copy(await relic.secretValue(ref), { concealed: true });
  await showHUD(`Copied ${ref.key}`);
}

async function pasteValue(ref: SecretRef) {
  await showToast({ style: Toast.Style.Animated, title: `Decrypting ${ref.key}` });
  const result = await pasteOrCopy({
    frontmostApp: getFrontmostApplication,
    load: () => relic.secretValue(ref),
    paste: (value) => Clipboard.paste(value),
    copy: (value) => Clipboard.copy(value, { concealed: true }),
  });
  if (result === "copied") {
    await showToast({
      style: Toast.Style.Success,
      title: `Copied ${ref.key}`,
      message: "Not pasted, because the app in front changed.",
    });
  }
}

export default function SearchSecrets() {
  const { primaryAction } = getPreferenceValues<Preferences.SearchSecrets>();
  const projects = useProjects();
  const [environmentId, setEnvironmentId] = useState("");
  const selection = findSelection(projects.data ?? [], environmentId);

  // Not cached: secret names stay in memory.
  const secrets = usePromise(
    async (projectId: string, environment: string) => ({
      projectId,
      environment,
      items: await relic.secretNames({ projectId, environment }),
    }),
    [selection?.project.id ?? "", selection?.environment.name ?? ""],
    { execute: selection !== null, onError: () => {} },
  );

  // usePromise keeps the old data while it loads. Rows of another environment must not show, because
  // their actions would run in the selected one.
  const loaded =
    secrets.data?.projectId === selection?.project.id && secrets.data?.environment === selection?.environment.name
      ? secrets.data
      : undefined;

  const error = projects.error ?? secrets.error;
  const isLoading = projects.isLoading || secrets.isLoading || (selection !== null && !loaded && !error);
  const hasEnvironments = projects.data?.some((project) => project.environments.length > 0);
  const refresh = () => {
    projects.revalidate();
    if (selection) secrets.revalidate();
  };

  const refreshAction = (
    <Action title="Refresh" icon={Icon.ArrowClockwise} shortcut={Keyboard.Shortcut.Common.Refresh} onAction={refresh} />
  );
  const createAction = selection?.project.canEdit && (
    <Action.Push
      title="Create Secret"
      icon={Icon.Plus}
      shortcut={Keyboard.Shortcut.Common.New}
      target={<SecretForm projects={projects.data ?? []} environmentId={environmentId} onSaved={secrets.revalidate} />}
    />
  );

  async function remove(ref: SecretRef) {
    const confirmed = await confirmAlert({
      title: `Delete ${ref.key}?`,
      message: "You can restore it with relic rollback.",
      primaryAction: { title: "Delete", style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) return;
    await showToast({ style: Toast.Style.Animated, title: `Deleting ${ref.key}` });
    await relic.deleteSecret(ref);
    secrets.revalidate();
    await showToast({ style: Toast.Style.Success, title: `Deleted ${ref.key}` });
  }

  function secretItem(secret: SecretName) {
    if (!selection) return null;
    const { project, environment } = selection;
    const ref: SecretRef = {
      projectId: project.id,
      environment: environment.name,
      folder: secret.folder,
      key: secret.name,
      scope: secret.scope,
    };
    const valueActions = [
      <Action key="copy" title="Copy Value" icon={Icon.Clipboard} onAction={() => copyValue(ref).catch(showError)} />,
      <Action key="paste" title="Paste Value" icon={Icon.Text} onAction={() => pasteValue(ref).catch(showError)} />,
    ];
    return (
      <List.Item
        key={`${secret.folder ?? ""}/${secret.name}/${secret.scope}`}
        icon={Icon.Key}
        title={secret.name}
        accessories={secret.scope === "shared" ? [] : [{ tag: secret.scope }]}
        actions={
          <ActionPanel>
            <ActionPanel.Section>
              {primaryAction === "paste" ? valueActions.reverse() : valueActions}
              <Action.CopyToClipboard
                title="Copy Name"
                icon={Icon.Clipboard}
                content={secret.name}
                shortcut={Keyboard.Shortcut.Common.CopyName}
              />
              <Action.CopyToClipboard
                title="Copy Reference"
                icon={Icon.Link}
                content={secretReference(environment.name, secret.folder, secret.name)}
                shortcut={{ modifiers: ["cmd", "shift"], key: "r" }}
              />
            </ActionPanel.Section>
            {project.canEdit && (
              <ActionPanel.Section>
                <Action.Push
                  title="Edit Value"
                  icon={Icon.Pencil}
                  shortcut={Keyboard.Shortcut.Common.Edit}
                  target={
                    <SecretForm
                      projects={projects.data ?? []}
                      environmentId={environmentId}
                      folder={secret.folder}
                      existing={{ key: secret.name, scope: secret.scope }}
                      onSaved={secrets.revalidate}
                    />
                  }
                />
                {createAction}
                <Action
                  title="Delete Secret"
                  icon={Icon.Trash}
                  style={Action.Style.Destructive}
                  shortcut={Keyboard.Shortcut.Common.Remove}
                  onAction={() => remove(ref).catch(showError)}
                />
              </ActionPanel.Section>
            )}
            <ActionPanel.Section>
              <Action.OpenInBrowser
                title="Open Project in Dashboard"
                icon={Icon.Globe}
                url={`https://withrelic.com/dashboard/projects/${encodeURIComponent(project.id)}`}
                shortcut={Keyboard.Shortcut.Common.Open}
              />
              {refreshAction}
            </ActionPanel.Section>
          </ActionPanel>
        }
      />
    );
  }

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Search secrets by name"
      searchBarAccessory={
        hasEnvironments ? (
          <EnvironmentListDropdown projects={projects.data ?? []} onChange={setEnvironmentId} />
        ) : undefined
      }
    >
      {error && !isLoading ? (
        <ErrorView error={error} onRetry={refresh} />
      ) : (
        <>
          {!isLoading && (
            <List.EmptyView
              icon={Icon.Key}
              title={hasEnvironments ? "No Secrets" : "No Environments"}
              description={hasEnvironments ? undefined : "Create a project and an environment in Relic."}
              actions={
                <ActionPanel>
                  {createAction}
                  {!hasEnvironments && (
                    <Action.OpenInBrowser
                      title="Open Dashboard"
                      icon={Icon.Globe}
                      url="https://withrelic.com/dashboard/projects"
                    />
                  )}
                  {refreshAction}
                </ActionPanel>
              }
            />
          )}
          {!error &&
            groupByFolder(loaded?.items ?? []).map(([folder, items]) => (
              <List.Section key={folder} title={folder || undefined}>
                {items.map(secretItem)}
              </List.Section>
            ))}
        </>
      )}
    </List>
  );
}
