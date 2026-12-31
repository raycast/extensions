import {
  Action,
  ActionPanel,
  Color,
  Grid,
  Icon,
  Keyboard,
  launchCommand,
  LaunchType,
  showToast,
  Toast,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { ReactNode, useRef, useState } from "react";
import { Install } from "./install-content";
import { InstanceStats } from "./instance-stats";
import { Instance, InstanceQuicklink, keywords, versionLabel } from "./instances";
import { LiveLog } from "./live-log";
import { ContentList } from "./manage-content";
import { MoreCommands } from "./more-commands";
import { errorDetails, OneClientErrorActions } from "./oneclient";
import { gameDir, instanceDir, latestLog } from "./paths";
import { ScreenshotGrid } from "./screenshots";
import { Logs } from "./search-logs";
import { DETAILS, shortcut } from "./shortcuts";
import { MainActions, State, useInstances } from "./use-instances";

type Command = "browse" | "launch" | "stop";

export interface Start {
  folder?: string;
}

const COLORS: Partial<Record<State, Color>> = { Running: Color.Green, Unknown: Color.Orange };

export function InstanceList({ command, folder }: { command: Command } & Start) {
  const [search, setSearch] = useState("");
  const started = useRef(false);

  const { data, error, isLoading, revalidate, begin, cancel, end } = useInstances(async (all) => {
    if (started.current) return;
    started.current = true;
    if (!folder) return;
    const start = all.find((s) => s.instance.folder_name === folder);
    if (!start) {
      await showToast({ style: Toast.Style.Failure, title: "This instance no longer exists" });
      return;
    }
    const { instance: found, game } = start;
    if (command === "launch") await begin(found);
    else if (command === "stop" && game) await end(found, game);
    else if (command === "stop") await showToast({ title: `${found.name} is not running` });
    else setSearch(found.name);
  });

  const shown = data
    ?.filter(({ state, game }) => command !== "stop" || game || ["Starting", "Canceling", "Stopping"].includes(state))
    .sort((a, b) => (command === "launch" ? 1 : -1) * (Number(!!a.game) - Number(!!b.game)));

  return (
    <Grid
      columns={3}
      aspectRatio="16/9"
      fit={Grid.Fit.Fill}
      isLoading={isLoading || !!shown?.some((s) => s.busy)}
      filtering
      searchText={search}
      onSearchTextChange={setSearch}
      searchBarPlaceholder={command === "stop" ? "Search running instances" : "Search by name, version or loader"}
    >
      {error ? (
        <Grid.EmptyView
          icon={Icon.Warning}
          {...errorDetails(error)}
          actions={<OneClientErrorActions error={error} retry={revalidate} />}
        />
      ) : (
        <Grid.EmptyView
          {...(search && shown?.length
            ? { icon: Icon.MagnifyingGlass, title: `No Instance Matches “${search}”` }
            : command === "stop"
              ? { icon: Icon.Moon, title: "Nothing Is Running" }
              : { icon: Icon.Box, title: "No Instances", description: "Create one in OneClient." })}
          actions={
            <ActionPanel>
              {search && <Action title="Clear Search" icon={Icon.XMarkCircle} onAction={() => setSearch("")} />}
              {command === "stop" && (
                <Action
                  title="Launch Instance"
                  icon={Icon.Play}
                  onAction={() =>
                    launchCommand({ name: "launch-instance", type: LaunchType.UserInitiated }).catch((error) =>
                      showFailureToast(error, { title: "Could not open Launch Instance" }),
                    )
                  }
                />
              )}
              <Refresh onAction={revalidate} />
              {command === "browse" && (
                <Action.Push title="More Commands" icon={Icon.Ellipsis} target={<MoreCommands />} />
              )}
            </ActionPanel>
          }
        />
      )}
      {shown?.map((status) => {
        const { instance, game, state, label, canAct } = status;
        const color = COLORS[state] ?? Color.Yellow;
        return (
          <Grid.Item
            key={instance.id}
            content={instance.art ?? "extension-icon.png"}
            title={instance.name}
            subtitle={[versionLabel(instance), state !== "Stopped" && label].filter(Boolean).join(" · ")}
            keywords={keywords(instance)}
            accessory={
              state === "Stopped"
                ? undefined
                : { icon: { source: Icon.CircleFilled, tintColor: color }, tooltip: label }
            }
            actions={
              <InstanceActions
                command={command}
                instance={instance}
                running={!!game}
                canAct={canAct}
                refresh={revalidate}
              >
                <MainActions status={status} begin={begin} cancel={cancel} end={end} />
              </InstanceActions>
            }
          />
        );
      })}
    </Grid>
  );
}

const Refresh = ({ onAction }: { onAction: () => void }) => (
  <Action title="Refresh" icon={Icon.ArrowClockwise} shortcut={Keyboard.Shortcut.Common.Refresh} onAction={onAction} />
);

interface ActionsProps {
  command: Command;
  instance: Instance;
  running: boolean;
  canAct: boolean;
  refresh: () => void;
  children: ReactNode;
}

function InstanceActions({ command, instance, running, canAct, refresh, children }: ActionsProps) {
  const folder = gameDir(instance.folder_name, instance.kind);
  const own = instanceDir(instance.folder_name);
  if (command === "stop") {
    return (
      <ActionPanel>
        {canAct && children}
        <Action.Push
          title="Live Log"
          icon={Icon.Terminal}
          target={<LiveLog title={instance.name} path={latestLog(instance)} />}
        />
        <Refresh onAction={refresh} />
        {running && <InstanceQuicklink instance={instance} command="stop" />}
      </ActionPanel>
    );
  }
  return (
    <ActionPanel>
      {canAct ? children : <Refresh onAction={refresh} />}
      <ActionPanel.Section>
        <Action.Push
          title="Manage Content"
          icon={Icon.Box}
          shortcut={shortcut("m")}
          target={<ContentList instance={instance} />}
        />
        <Action.Push
          title="Install Content"
          icon={Icon.Download}
          shortcut={shortcut("i")}
          target={<Install instance={instance} />}
        />
        <Action.Push
          title="Stats"
          icon={Icon.BarChart}
          shortcut={DETAILS}
          target={<InstanceStats instance={instance} />}
          onPop={refresh}
        />
      </ActionPanel.Section>
      <ActionPanel.Section>
        <Action.Push
          title="Search Logs"
          icon={Icon.Document}
          shortcut={shortcut("l", "shift")}
          target={<Logs instance={instance.folder_name} />}
        />
        <Action.Push
          title="Search Screenshots"
          icon={Icon.Image}
          shortcut={shortcut("s", "shift")}
          target={<ScreenshotGrid instance={instance.folder_name} />}
        />
      </ActionPanel.Section>
      <ActionPanel.Section>
        <Action.Open title="Open Folder" icon={Icon.Folder} shortcut={Keyboard.Shortcut.Common.Open} target={folder} />
        <ActionPanel.Submenu title="More…" icon={Icon.Ellipsis} shortcut={shortcut("m", "shift")}>
          <Action.Push title="More Commands" icon={Icon.Terminal} target={<MoreCommands instance={instance} />} />
          <InstanceQuicklink instance={instance} command="launch" />
          {folder !== own && <Action.Open title="Open Instance Folder" icon={Icon.Box} target={own} />}
        </ActionPanel.Submenu>
        {canAct && <Refresh onAction={refresh} />}
      </ActionPanel.Section>
    </ActionPanel>
  );
}
