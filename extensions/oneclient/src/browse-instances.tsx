import { Action, ActionPanel, Color, Grid, Icon, Keyboard } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { getRunning, stop } from "./games";
import { CreateQuickLaunch, getInstances, launch, versionLabel } from "./instances";
import { LiveLog } from "./live-log";
import { errorDetails, OneClientErrorActions } from "./oneclient";
import { gameDir, instanceDir } from "./paths";
import Screenshots from "./screenshots";

async function getStatus() {
  const [instances, running] = await Promise.all([getInstances(), getRunning()]);
  return instances.map((instance) => ({
    ...instance,
    games: running.filter((g) => g.folder_name === instance.folder_name),
  }));
}

export default function BrowseInstances() {
  const { data, error, isLoading, revalidate } = usePromise(getStatus, [], { onError: () => {} });

  return (
    <Grid
      columns={3}
      aspectRatio="16/9"
      fit={Grid.Fit.Fill}
      isLoading={isLoading}
      searchBarPlaceholder="Search instances"
    >
      <Grid.EmptyView
        icon={error ? Icon.Warning : Icon.Box}
        {...(error ? errorDetails(error) : { title: "No Instances" })}
        actions={error ? <OneClientErrorActions error={error} retry={revalidate} /> : undefined}
      />
      {data?.map((instance) => {
        const folder = gameDir(instance.folder_name, instance.kind);
        const log = join(folder, "logs", "latest.log");
        const [game] = instance.games;
        return (
          <Grid.Item
            key={instance.folder_name}
            content={instance.art ?? "extension-icon.png"}
            title={instance.name}
            subtitle={[versionLabel(instance), game && "Running"].filter(Boolean).join(" · ")}
            keywords={[instance.mc_version]}
            accessory={game && { icon: { source: Icon.CircleFilled, tintColor: Color.Green }, tooltip: "Running" }}
            actions={
              <ActionPanel>
                <ActionPanel.Section title="View">
                  {existsSync(log) && (
                    <Action.Push
                      title="View Live Log"
                      icon={Icon.Terminal}
                      target={<LiveLog title={instance.name} path={log} />}
                    />
                  )}
                  <Action.Push
                    title="View Screenshots"
                    icon={Icon.Image}
                    target={<Screenshots instance={instance.folder_name} />}
                  />
                </ActionPanel.Section>
                <ActionPanel.Section title="Play">
                  {game ? (
                    <Action
                      title="Stop Instance"
                      icon={Icon.Stop}
                      style={Action.Style.Destructive}
                      onAction={async () => {
                        await stop(game);
                        revalidate();
                      }}
                    />
                  ) : (
                    <Action title="Launch Instance" icon={Icon.Play} onAction={() => launch(instance)} />
                  )}
                  <CreateQuickLaunch instance={instance} />
                </ActionPanel.Section>
                <ActionPanel.Section title="Files">
                  <Action.Open title="Open Game Folder" icon={Icon.Folder} target={folder} />
                  {folder !== instanceDir(instance.folder_name) && (
                    <Action.Open
                      title="Open Instance Folder"
                      icon={Icon.Box}
                      target={instanceDir(instance.folder_name)}
                    />
                  )}
                  <Action.CopyToClipboard title="Copy Game Folder Path" content={folder} />
                </ActionPanel.Section>
                <Action
                  title="Refresh"
                  icon={Icon.ArrowClockwise}
                  shortcut={Keyboard.Shortcut.Common.Refresh}
                  onAction={revalidate}
                />
              </ActionPanel>
            }
          />
        );
      })}
    </Grid>
  );
}
