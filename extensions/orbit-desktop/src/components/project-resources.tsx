import { statSync } from "node:fs";
import { basename } from "node:path";
import {
  Action,
  ActionPanel,
  Icon,
  List,
  LaunchType,
  launchCommand,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useProject } from "../hooks/use-orbit.ts";
import { projectDeepLink, type Project } from "../lib/orbit.ts";
import { resourceUrl } from "../lib/projects.ts";
import { ConnectionActions } from "./common.tsx";

function available(path: string): boolean {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}

export function CaptureActions({ projectId }: { projectId: string }) {
  return (
    <>
      <Action
        title="Quick Add Task"
        icon={Icon.Plus}
        onAction={async () => {
          try {
            await launchCommand({
              name: "quick-add-task",
              type: LaunchType.UserInitiated,
              context: { projectId },
            });
          } catch (error) {
            await showFailureToast(error, {
              title: "Could Not Open Quick Add Task",
            });
          }
        }}
      />
      <Action
        title="Append to Scratchpad"
        icon={Icon.Pencil}
        onAction={async () => {
          try {
            await launchCommand({
              name: "append-to-scratchpad",
              type: LaunchType.UserInitiated,
              context: { projectId },
            });
          } catch (error) {
            await showFailureToast(error, {
              title: "Could Not Open Append to Scratchpad",
            });
          }
        }}
      />
    </>
  );
}

export function ProjectResources({ project }: { project: Project }) {
  const { details, loading, error, refresh } = useProject(project.id);
  return (
    <List
      navigationTitle={`${project.name} — Resources`}
      isLoading={loading}
      searchBarPlaceholder="Search folders, repositories, and links"
    >
      <List.EmptyView
        title={
          error
            ? "Could Not Load Resources"
            : loading
              ? "Loading Resources"
              : "No Project Resources"
        }
        description={error}
        actions={
          <ActionPanel>
            <Action.Open
              title="Open in Orbit"
              target={projectDeepLink(project.id)}
            />
            <ConnectionActions refresh={refresh} />
          </ActionPanel>
        }
      />
      <List.Section title="Folders">
        {details?.folders.map((folder) => {
          const exists = available(folder.path);
          return (
            <List.Item
              key={folder.id}
              title={basename(folder.path) || folder.path}
              subtitle={folder.path}
              icon={Icon.Folder}
              accessories={exists ? [] : [{ text: "Unavailable" }]}
              actions={
                <ActionPanel>
                  {exists && (
                    <>
                      <Action.Open
                        title="Open Folder"
                        target={folder.path}
                        icon={Icon.Finder}
                      />
                      <Action.OpenWith
                        title="Open in Editor…"
                        path={folder.path}
                        icon={Icon.Code}
                      />
                      <Action.Open
                        title="Open in Terminal"
                        target={folder.path}
                        application="com.apple.Terminal"
                        icon={Icon.Terminal}
                      />
                    </>
                  )}
                  <Action.CopyToClipboard
                    title="Copy Folder Path"
                    content={folder.path}
                  />
                  <ConnectionActions refresh={refresh} />
                </ActionPanel>
              }
            />
          );
        })}
      </List.Section>
      <List.Section title="Repositories">
        {details?.repositories.map((repository) => {
          const url = resourceUrl(repository.remote_url, true);
          return (
            <List.Item
              key={repository.id}
              title={repository.name}
              subtitle={repository.remote_url}
              icon={Icon.Code}
              actions={
                <ActionPanel>
                  {url && (
                    <Action.OpenInBrowser title="Open Repository" url={url} />
                  )}
                  <Action.CopyToClipboard
                    title="Copy Repository URL"
                    content={repository.remote_url}
                  />
                  <ConnectionActions refresh={refresh} />
                </ActionPanel>
              }
            />
          );
        })}
      </List.Section>
      <List.Section title="Links">
        {details?.links.map((link) => {
          const url = resourceUrl(link.url);
          return (
            <List.Item
              key={link.id}
              title={link.label}
              subtitle={link.url}
              icon={Icon.Link}
              actions={
                <ActionPanel>
                  {url && <Action.Open title="Open Link" target={url} />}
                  <Action.CopyToClipboard
                    title="Copy Link"
                    content={link.url}
                  />
                  <ConnectionActions refresh={refresh} />
                </ActionPanel>
              }
            />
          );
        })}
      </List.Section>
    </List>
  );
}
