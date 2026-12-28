import { Action, ActionPanel, Keyboard, Alert, confirmAlert, Detail, Icon, List, showToast, Toast } from "@raycast/api";
import { useCachedPromise, usePromise } from "@raycast/utils";
import { randomUUID } from "node:crypto";
import { useState } from "react";
import { appDashboardUrl, ContainerApp, liveUrl, logsMarkdown, previousRelease } from "./api";
import { accountKey, client, failureText, showFailure, toneColor } from "./ui";

function Logs({ app }: { app: ContainerApp }) {
  const { data, isLoading, revalidate } = usePromise(() => client().logs(app.id, 200), [], {
    onError: (err) => showFailure("Could not load logs", err),
  });
  return (
    <Detail
      navigationTitle={`${app.name} logs`}
      isLoading={isLoading}
      markdown={data ? logsMarkdown(data) : ""}
      actions={
        <ActionPanel>
          <Action title="Reload Logs" icon={Icon.ArrowClockwise} onAction={revalidate} />
          <Action.CopyToClipboard title="Copy Logs" icon={Icon.Clipboard} content={data ? logsMarkdown(data) : ""} />
        </ActionPanel>
      }
    />
  );
}

async function rollBack(app: ContainerApp, done: () => void): Promise<void> {
  try {
    const api = client();
    // Read the app now, never from the list cache: a deploy since the list loaded moves "current".
    const fresh = await api.getApp(app.id);
    const target = previousRelease(await api.releases(app.id), fresh.current_release);
    if (!target) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Nothing to roll back to",
        message: "No earlier release is confirmed to have gone live. Older ones are in the dashboard.",
      });
      return;
    }
    const ok = await confirmAlert({
      title: `Roll ${fresh.name || app.name} back to release ${target.number}?`,
      message: `Release ${fresh.current_release} (live now) is replaced by release ${target.number}. You can roll forward again from the dashboard.`,
      primaryAction: { title: "Roll Back", style: Alert.ActionStyle.Destructive },
    });
    if (!ok) return;
    const toast = await showToast({ style: Toast.Style.Animated, title: "Rolling back" });
    const release = await api.rollback(app.id, target.number, randomUUID());
    toast.style = Toast.Style.Success;
    toast.title = `Release ${release.number} is rolling out`;
    done();
  } catch (err) {
    await showFailure("Rollback failed", err);
  }
}

export default function Command() {
  const [search, setSearch] = useState("");
  const { data, error, isLoading, revalidate } = useCachedPromise(
    // The account key in the arguments keys the cache: another org's apps never show after a key change.
    // eslint-disable-next-line @typescript-eslint/no-unused-vars -- the argument is only the cache key
    (_account: string) => client().listApps(),
    [accountKey()],
    { onError: (err) => showFailure("Could not load your apps", err) },
  );
  return (
    <List isLoading={isLoading} filtering onSearchTextChange={setSearch} searchBarPlaceholder="Search Zinn Deploy apps">
      <List.EmptyView
        icon={error ? Icon.Warning : undefined}
        title={error ? "Could not load your apps" : search.trim() && data?.length ? "No app matches" : "No apps yet"}
        description={
          error
            ? failureText(error)
            : search.trim() && data?.length
              ? "Try another name or domain."
              : "Deploy your first app from your AI coder, the zinn CLI or the dashboard."
        }
        actions={
          <ActionPanel>
            {error ? <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={revalidate} /> : null}
            <Action.OpenInBrowser title="Open Zinn Deploy" icon={Icon.AppWindow} url={appDashboardUrl()} />
          </ActionPanel>
        }
      />
      {(error ? [] : (data ?? [])).map((app) => (
        <List.Item
          key={app.id}
          title={app.name}
          subtitle={liveUrl(app).replace("https://", "")}
          keywords={[app.slug, app.host, ...(app.custom_domains ?? [])]}
          accessories={[
            ...(app.current_release ? [{ text: `release ${app.current_release}` }] : []),
            { tag: { value: app.status, color: toneColor(app.status) }, tooltip: app.status_detail || app.status },
          ]}
          actions={
            <ActionPanel>
              <Action.OpenInBrowser title="Open Live App" icon={Icon.Globe} url={liveUrl(app)} />
              <Action.Push title="Show Logs" icon={Icon.Terminal} target={<Logs app={app} />} />
              <Action.OpenInBrowser
                title="Open in Dashboard"
                icon={Icon.AppWindow}
                url={appDashboardUrl(app)}
                shortcut={Keyboard.Shortcut.Common.Open}
              />
              <Action.CopyToClipboard
                title="Copy Live URL"
                icon={Icon.Clipboard}
                content={liveUrl(app)}
                shortcut={Keyboard.Shortcut.Common.Copy}
              />
              <Action
                title="Roll Back to Previous Release"
                icon={Icon.RotateAntiClockwise}
                style={Action.Style.Destructive}
                shortcut={{
                  macOS: { modifiers: ["cmd", "shift"], key: "b" },
                  Windows: { modifiers: ["ctrl", "shift"], key: "b" },
                }}
                onAction={() => rollBack(app, revalidate)}
              />
              <Action
                title="Reload"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={revalidate}
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
