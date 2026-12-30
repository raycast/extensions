import { Action, ActionPanel, Grid, Icon, Keyboard } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { readdir, stat } from "node:fs/promises";
import { basename, join } from "node:path";
import { useState } from "react";
import { byGameDir, getInstances, Instance } from "./instances";
import { errorDetails, OneClientErrorActions } from "./oneclient";

interface Screenshot {
  path: string;
  instances: Instance[];
  taken: Date;
}

async function getScreenshots() {
  const instances = await getInstances();
  const screenshots: Screenshot[] = [];
  for (const [folder, sharing] of byGameDir(instances)) {
    const files = await readdir(join(folder, "screenshots")).catch(() => []);
    for (const file of files.filter((f) => /\.(png|jpe?g)$/i.test(f))) {
      const path = join(folder, "screenshots", file);
      const info = await stat(path).catch(() => undefined);
      if (info) screenshots.push({ path, instances: sharing, taken: info.birthtime });
    }
  }
  screenshots.sort((a, b) => b.taken.getTime() - a.taken.getTime());
  return { screenshots, instances };
}

/** Browse Instances passes an instance to start on. Otherwise the last choice is remembered. */
export default function Screenshots({ instance: only }: { instance?: string }) {
  const [instance, setInstance] = useState(only ?? "all");
  const { data, error, isLoading, revalidate } = usePromise(getScreenshots, [], { onError: () => {} });
  const shown = data?.screenshots.filter(
    (s) => instance === "all" || s.instances.some((i) => i.folder_name === instance),
  );

  return (
    <Grid
      isLoading={isLoading}
      columns={3}
      aspectRatio="16/9"
      searchBarPlaceholder="Search screenshots"
      searchBarAccessory={
        data && (
          <Grid.Dropdown id="instance" tooltip="Instance" defaultValue={only} storeValue={!only} onChange={setInstance}>
            <Grid.Dropdown.Item value="all" title="All Instances" />
            {data.instances.map((i) => (
              <Grid.Dropdown.Item key={i.folder_name} value={i.folder_name} title={i.name} />
            ))}
          </Grid.Dropdown>
        )
      }
    >
      <Grid.EmptyView
        icon={error ? Icon.Warning : Icon.Image}
        {...(error ? errorDetails(error) : { title: "No Screenshots", description: "Press F2 in game to take one." })}
        actions={error ? <OneClientErrorActions error={error} retry={revalidate} /> : undefined}
      />
      {shown?.map(({ path, instances, taken }) => (
        <Grid.Item
          key={path}
          content={{ source: path }}
          title={taken.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}
          subtitle={instances.map((i) => i.name).join(", ")}
          keywords={[basename(path), ...instances.flatMap((i) => [i.name, i.mc_version])]}
          quickLook={{ path }}
          actions={
            <ActionPanel>
              <Action.Open title="Open Screenshot" target={path} />
              <Action.CopyToClipboard title="Copy Screenshot" content={{ file: path }} />
              <Action.ToggleQuickLook shortcut={Keyboard.Shortcut.Common.ToggleQuickLook} />
              <Action.ShowInFinder path={path} />
            </ActionPanel>
          }
        />
      ))}
    </Grid>
  );
}
