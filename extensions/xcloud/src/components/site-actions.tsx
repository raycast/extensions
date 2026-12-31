import { Action, ActionPanel, Clipboard, Icon, Keyboard, Toast, closeMainWindow, open, showHUD } from "@raycast/api";
import { api, dashboardLink } from "../lib/api";
import { confirm, showError, withToast } from "../lib/feedback";
import { isTaskDone, poll } from "../lib/poll";
import { openSsh, serverAddress, sshCommand } from "../lib/ssh";
import type { Site } from "../lib/types";
import { EventOutput, SiteEvents } from "./site-events";
import { Vulnerabilities } from "./vulnerabilities";
import { WordPressUpdates } from "./wordpress-updates";

async function logIn(site: Site) {
  await withToast({ loading: "Logging in to WordPress…", failure: "Could not log in to WordPress" }, async () => {
    const url = dashboardLink((await api.magicLogin(site.uuid)).url);
    if (!url) throw new Error("xCloud did not return a login link");
    await open(url);
    await closeMainWindow();
    return { title: "Opened WP Admin" };
  });
}

async function purgeCache(site: Site) {
  await withToast({ loading: "Purging caches…", failure: "Could not purge the cache" }, async () => {
    const { caches = {} } = await api.purgeCache(site.uuid);
    const queued = Object.values(caches).filter((state) => state === "queued").length;
    return queued
      ? { title: `Purging ${queued} ${queued === 1 ? "cache" : "caches"}`, message: site.name }
      : { title: "No cache to purge", message: "Caching is off for this site" };
  });
}

/** Starts a deploy or a backup and follows it until xCloud reports how it ended. */
async function runTask(
  site: Site,
  labels: { loading: string; failure: string; done: string; running: string },
  start: () => Promise<{ task_uuid: string | null }>,
  showOutput: (taskUuid: string) => void,
) {
  await withToast(labels, async (toast) => {
    const { task_uuid: uuid } = await start();
    if (!uuid) return { title: labels.running, message: site.name };
    const primaryAction = { title: "View Output", onAction: () => showOutput(uuid) };
    toast.message = site.name;
    toast.primaryAction = primaryAction;
    const task = await poll(() => api.event(site.uuid, uuid), isTaskDone);
    if (!task) return { title: labels.running, message: site.name, primaryAction };
    if (task.status !== "finished") {
      return { title: labels.failure, message: site.name, style: Toast.Style.Failure, primaryAction };
    }
    return { title: labels.done, message: site.name, primaryAction };
  });
}

async function withSshTarget(site: Site, use: (user: string, address: string) => Promise<void>) {
  try {
    const [user, server] = await Promise.all([api.siteUser(site.uuid), api.server(site.server_uuid)]);
    if (!user) throw new Error("This site has no SSH user");
    await use(user, serverAddress(server));
  } catch (error) {
    await showError("Could not get the SSH details", error);
  }
}

type Props = { site: Site; onRefresh: () => void; push: (view: React.ReactNode) => void };

export function SiteActions({ site, onRefresh, push }: Props) {
  const domain = site.domain_name || site.name;
  const isWordPress = site.type === "wordpress";
  const showOutput = (taskUuid: string) => push(<EventOutput siteUuid={site.uuid} taskUuid={taskUuid} />);

  const deploy = async () => {
    if (!(await confirm(`Deploy ${domain}?`, "xCloud pulls the latest code and runs your deploy script.", "Deploy"))) {
      return;
    }
    const labels = { loading: "Deploying…", failure: "Deploy failed", done: "Deployed", running: "Deploy is running" };
    await runTask(site, labels, () => api.deploy(site.uuid), showOutput);
    onRefresh();
  };

  const backup = (type: "local" | "remote") => {
    const labels = {
      loading: "Backing up…",
      failure: "Backup failed",
      done: "Backup finished",
      running: "Backup is running",
    };
    return runTask(site, labels, () => api.backup(site.uuid, type), showOutput);
  };

  return (
    <ActionPanel>
      <ActionPanel.Section>
        <Action.OpenInBrowser title="Open Site" url={`https://${domain}`} />
        {isWordPress && <Action title="Log in to WordPress" icon={Icon.Key} onAction={() => logIn(site)} />}
        <Action.OpenInBrowser
          title="Open in xCloud"
          icon={Icon.Cloud}
          url={site.dashboard_url}
          shortcut={Keyboard.Shortcut.Common.Open}
        />
      </ActionPanel.Section>
      <ActionPanel.Section title="Manage">
        <Action
          title="Purge All Caches"
          icon={Icon.Bolt}
          shortcut={{ modifiers: ["cmd", "shift"], key: "p" }}
          onAction={() => purgeCache(site)}
        />
        {site.is_git && (
          <Action
            title="Deploy Latest Code"
            icon={Icon.Rocket}
            shortcut={{ modifiers: ["cmd", "shift"], key: "d" }}
            onAction={deploy}
          />
        )}
        {site.is_backup_supported && (
          <ActionPanel.Submenu
            title="Back up Now…"
            icon={Icon.SaveDocument}
            shortcut={{ modifiers: ["cmd", "shift"], key: "b" }}
          >
            <Action title="To This Server" icon={Icon.HardDrive} onAction={() => backup("local")} />
            <Action title="To Remote Storage" icon={Icon.Cloud} onAction={() => backup("remote")} />
          </ActionPanel.Submenu>
        )}
      </ActionPanel.Section>
      <ActionPanel.Section title="View">
        {isWordPress && (
          <Action.Push
            title="View WordPress Updates"
            icon={Icon.ArrowUpCircle}
            shortcut={{ modifiers: ["cmd"], key: "u" }}
            target={<WordPressUpdates site={site} />}
          />
        )}
        {isWordPress && (
          <Action.Push title="View Vulnerabilities" icon={Icon.Shield} target={<Vulnerabilities site={site} />} />
        )}
        <Action.Push
          title="View Recent Events"
          icon={Icon.Clock}
          shortcut={{ modifiers: ["cmd", "shift"], key: "e" }}
          target={<SiteEvents site={site} />}
        />
      </ActionPanel.Section>
      <ActionPanel.Section title="Connect">
        <Action
          title="Connect via SSH"
          icon={Icon.Terminal}
          shortcut={{ modifiers: ["cmd"], key: "t" }}
          onAction={() => withSshTarget(site, openSsh)}
        />
        <Action
          title="Copy SSH Command"
          icon={Icon.Clipboard}
          onAction={() =>
            withSshTarget(site, async (user, address) => {
              await Clipboard.copy(sshCommand(user, address));
              await showHUD("Copied SSH command");
            })
          }
        />
        <Action.CopyToClipboard title="Copy Domain" content={domain} shortcut={Keyboard.Shortcut.Common.Copy} />
      </ActionPanel.Section>
      <ActionPanel.Section>
        <Action
          title="Refresh"
          icon={Icon.ArrowClockwise}
          shortcut={Keyboard.Shortcut.Common.Refresh}
          onAction={onRefresh}
        />
      </ActionPanel.Section>
    </ActionPanel>
  );
}
