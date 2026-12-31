import {
  Clipboard,
  getPreferenceValues,
  Icon,
  launchCommand,
  LaunchType,
  MenuBarExtra,
  openExtensionPreferences,
  showHUD,
} from "@raycast/api";
import type { LaunchProps } from "@raycast/api";
import { launchStream } from "./launch.ts";
import { installCommand } from "./missing-cli.tsx";
import { checkedTime, useStreamSnapshot } from "./stream-cache.ts";
import { activityLabel, MissingCliError } from "./workstream.ts";
import type { Settings, StreamSummary } from "./workstream.ts";

async function launchFromMenu(
  title: string,
  options: Parameters<typeof launchCommand>[0],
) {
  try {
    await launchCommand(options);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await showHUD(`Could not launch ${title}. ${message}`);
  }
}

async function openStream(summary: StreamSummary, settings: Settings) {
  try {
    await launchStream(settings, summary.name, {
      editor: settings.editor ?? "vscode",
    });
  } catch (error) {
    await showHUD(error instanceof Error ? error.message : String(error));
  }
}

export default function MenuBarWorkstreams({
  launchContext,
}: LaunchProps<{ launchContext: { refresh?: boolean } }>) {
  const settings = getPreferenceValues<Preferences>();
  const { snapshot, error, isLoading } = useStreamSnapshot(settings, {
    force: launchContext?.refresh,
    onError: console.error,
  });
  const streams = snapshot?.streams ?? [];

  const leased = streams.filter((s) => s.owner !== "idle");
  const idle = streams.filter((s) => s.owner === "idle");
  const dirtyCount = streams.filter((s) => !s.clean).length;
  const activeRepoCount = streams.every((s) => s.active_repos !== undefined)
    ? streams.reduce((total, s) => total + (s.active_repos ?? 0), 0)
    : undefined;

  const missingCli = !snapshot && error instanceof MissingCliError;
  const title = !snapshot
    ? missingCli
      ? "ws: setup"
      : error
        ? "ws: err"
        : undefined
    : dirtyCount > 0
      ? `${streams.length} (${dirtyCount} dirty)`
      : `${streams.length}`;

  return (
    <MenuBarExtra
      icon={dirtyCount > 0 ? Icon.ExclamationMark : Icon.Folder}
      title={title}
      tooltip={
        error
          ? `Refresh failed: ${error.message}${snapshot ? ` · Last checked at ${checkedTime(snapshot.checkedAt)}` : ""}`
          : snapshot
            ? `${streams.length} workstreams${settings.showOwners ? ` · ${leased.length} leased` : ""} · ${dirtyCount} dirty${activeRepoCount === undefined ? "" : ` · ${activeRepoCount} active ${activeRepoCount === 1 ? "repo" : "repos"}`} · Git checked at ${checkedTime(snapshot.checkedAt)}`
            : "Loading workstreams…"
      }
      isLoading={isLoading}
    >
      {missingCli ? (
        <MenuBarExtra.Item
          icon={Icon.Terminal}
          title="Copy Workstream CLI Install Command"
          tooltip={installCommand}
          onAction={async () => {
            await Clipboard.copy(installCommand);
            await showHUD(
              "Copied. Paste it in Terminal to install Workstream.",
            );
          }}
        />
      ) : (
        error && (
          <MenuBarExtra.Item title={`Refresh failed: ${error.message}`} />
        )
      )}
      {!snapshot ? (
        !error && <MenuBarExtra.Item title="Loading workstreams…" />
      ) : streams.length === 0 ? (
        <MenuBarExtra.Item title="No workstreams" />
      ) : (
        <>
          {!settings.showOwners && (
            <MenuBarExtra.Section title={`Workstreams (${streams.length})`}>
              {streams.map((s) => (
                <MenuBarExtra.Item
                  key={s.name}
                  icon={s.clean ? Icon.Folder : Icon.ExclamationMark}
                  title={s.name}
                  subtitle={`${activityLabel(s.repo_count, s.active_repos)}${s.clean ? "" : " · dirty"}`}
                  onAction={() => void openStream(s, settings)}
                />
              ))}
            </MenuBarExtra.Section>
          )}
          {settings.showOwners && leased.length > 0 && (
            <MenuBarExtra.Section title={`Leased (${leased.length})`}>
              {leased.map((s) => (
                <MenuBarExtra.Item
                  key={s.name}
                  icon={s.clean ? Icon.Lock : Icon.ExclamationMark}
                  title={s.name}
                  subtitle={`${s.owner} · ${activityLabel(s.repo_count, s.active_repos)}${s.clean ? "" : " · dirty"}`}
                  onAction={() => void openStream(s, settings)}
                />
              ))}
            </MenuBarExtra.Section>
          )}
          {settings.showOwners && idle.length > 0 && (
            <MenuBarExtra.Section title={`Idle (${idle.length})`}>
              {idle.map((s) => (
                <MenuBarExtra.Item
                  key={s.name}
                  icon={s.clean ? Icon.LockUnlocked : Icon.ExclamationMark}
                  title={s.name}
                  subtitle={`${activityLabel(s.repo_count, s.active_repos)}${s.clean ? "" : " · dirty"}`}
                  onAction={() => void openStream(s, settings)}
                />
              ))}
            </MenuBarExtra.Section>
          )}
        </>
      )}
      <MenuBarExtra.Section>
        <MenuBarExtra.Item
          title="Resume Last Workstream"
          icon={Icon.ArrowRight}
          onAction={() =>
            launchFromMenu("Resume Last Workstream", {
              name: "resume-workstream",
              type: LaunchType.UserInitiated,
            })
          }
        />
        <MenuBarExtra.Item
          title="List Workstreams"
          icon={Icon.List}
          onAction={() =>
            launchFromMenu("List Workstreams", {
              name: "list-workstreams",
              type: LaunchType.UserInitiated,
            })
          }
        />
        <MenuBarExtra.Item
          title="New Workstream"
          icon={Icon.Plus}
          onAction={() =>
            launchFromMenu("New Workstream", {
              name: "new-workstream",
              type: LaunchType.UserInitiated,
            })
          }
        />
        <MenuBarExtra.Item
          title="Refresh"
          icon={Icon.ArrowClockwise}
          onAction={() =>
            launchFromMenu("Workstream Monitor", {
              name: "menubar-workstreams",
              type: LaunchType.Background,
              context: { refresh: true },
            })
          }
        />
        <MenuBarExtra.Item
          title="Preferences…"
          icon={Icon.Gear}
          onAction={openExtensionPreferences}
        />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
