import { Action, ActionPanel, Color, Icon, Image, List } from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { useState } from "react";
import { oneclient } from "./cli";
import { readDownload } from "./downloads";
import { useInstall } from "./install-warning";
import { createInstance, getInstances, Instance } from "./instances";
import { KIND_TITLES, LOADERS } from "./jar";
import { offerRestart } from "./launch";
import { KIND_ICONS } from "./manage-content";
import { errorDetails } from "./oneclient";
import { addPackage, getContent, inOrder } from "./packages";
import { fetchPack, getPackMods, PackMod, readPack } from "./packs";
import { withToast } from "./toast";

export type PackSource = { path: string } | { project: string; version?: string };

interface Props {
  source: PackSource;
  instance?: Instance;
  onDone?: () => void;
}

async function getData(source: PackSource) {
  const { pack, version } =
    "path" in source
      ? { pack: await readPack(source.path), version: undefined }
      : await fetchPack(source.project, source.version);
  const [mods, instances] = await Promise.all([getPackMods(pack.projects), getInstances()]);
  return { version, pack, mods, instances };
}

export function PackView({ source, instance, onDone }: Props) {
  const { data, error, isLoading, revalidate } = usePromise(getData, [source], { onError: () => {} });
  const [removed, setRemoved] = useState<string[]>([]);
  const install = useInstall();
  if (!data) {
    return (
      <List isLoading={isLoading} searchBarPlaceholder="Search this modpack">
        {error && (
          <List.EmptyView
            icon={Icon.Warning}
            {...errorDetails(error)}
            title="Could Not Open the Modpack"
            actions={
              <ActionPanel>
                <Action title="Retry" icon={Icon.ArrowClockwise} onAction={revalidate} />
              </ActionPanel>
            }
          />
        )}
      </List>
    );
  }
  const { version, pack, mods, instances } = data;
  const chosen = mods.filter((m) => !removed.includes(m.id));
  const what = removed.length ? `${chosen.length} Selected` : `All ${mods.length}`;
  const fitting = instances.filter(
    (i) => LOADERS[i.mc_loader]?.toLowerCase() === pack.loader && (!instance || i.id === instance.id),
  );

  const add = async (to: Instance) => {
    const has = new Set((await getContent([to])).filter((c) => c.enabled).map((c) => c.project));
    const missing = chosen.filter((m) => !has.has(m.id));
    if (!missing.length) return `${to.name} has them already`;
    const failed = await addPackage(to, ...missing.map((m) => `mr:${m.id}`));
    const names = missing.filter((m) => failed.includes(`mr:${m.id}`)).map((m) => m.title);
    return names.length ? `${to.name}, without ${names.join(", ")}` : to.name;
  };
  const run = (work: () => Promise<string>, to?: Instance) =>
    withToast(
      `Installing ${pack.name} in ${to?.name ?? "a new instance"}`,
      `Installed ${pack.name}`,
      `Could not install ${pack.name}`,
      async (toast) => {
        const where = await inOrder(work);
        onDone?.();
        return [where, to && (await offerRestart(toast, [to]))].filter(Boolean).join(" · ");
      },
      `${JSON.stringify(source)} ${to?.id}`,
    );

  const whole = (
    <Action
      title="Install as New Instance"
      icon={Icon.Plus}
      onAction={async () => {
        if ("path" in source) {
          try {
            if (await install([{ download: await readDownload(source.path), kind: "modpack" }])) onDone?.();
          } catch (error) {
            await showFailureToast(error, { title: `Could not install ${pack.name}` });
          }
          return;
        }
        await run(async () => {
          await oneclient("import", "modpack", "--provider", "modrinth", "--version", version!.id, version!.project_id);
          return "New instance";
        });
      }}
    />
  );
  const addTo = fitting.length > 0 && chosen.length > 0 && (
    <ActionPanel.Submenu title={`Add ${what} to…`} icon={Icon.Download}>
      {fitting.map((i) => (
        <Action key={i.id} title={i.name} icon={Icon.Download} onAction={() => run(() => add(i), i)} />
      ))}
    </ActionPanel.Submenu>
  );
  const fresh = removed.length > 0 && chosen.length > 0 && (
    <Action
      title={`New Instance with ${what}`}
      icon={Icon.Plus}
      onAction={() =>
        run(async () => {
          const made = await createInstance(pack.name, pack.minecraft, pack.loader);
          return add(made).catch((error: Error) => {
            throw new Error(`${made.name} was made, but nothing is in it. ${error.message}`);
          });
        })
      }
    />
  );

  const item = ({ id, title, description, icon_url, project_type }: PackMod) => {
    const on = !removed.includes(id);
    const icon: Image.ImageLike = icon_url
      ? { source: icon_url, fallback: KIND_ICONS[project_type] }
      : KIND_ICONS[project_type];
    return (
      <List.Item
        key={id}
        id={id}
        icon={icon}
        title={title}
        subtitle={description}
        accessories={[{ icon: on ? { source: Icon.CheckCircle, tintColor: Color.Green } : Icon.Circle }]}
        actions={
          <ActionPanel>
            <Action
              title={on ? "Deselect" : "Select"}
              icon={on ? Icon.Circle : Icon.CheckCircle}
              onAction={() => setRemoved(on ? [...removed, id] : removed.filter((r) => r !== id))}
            />
            <Action.OpenInBrowser url={`https://modrinth.com/project/${id}`} />
            {addTo}
            {fresh}
            {whole}
            <Action
              title={chosen.length ? "Deselect All" : "Select All"}
              icon={chosen.length ? Icon.Circle : Icon.CheckCircle}
              onAction={() => setRemoved(chosen.length ? mods.map((m) => m.id) : [])}
            />
          </ActionPanel>
        }
      />
    );
  };

  return (
    <List navigationTitle={pack.name} searchBarPlaceholder={`Search what is in ${pack.name}`}>
      <List.Section
        title={pack.name}
        subtitle={[
          `${pack.minecraft} ${LOADERS.find((l) => l.toLowerCase() === pack.loader)}`,
          ...(pack.elsewhere ? [`${pack.elsewhere} not on Modrinth, only in the whole pack`] : []),
        ].join(" · ")}
      >
        <List.Item
          id="whole"
          icon={Icon.Plus}
          title="Install as New Instance"
          subtitle="Everything, with the pack's settings"
          actions={<ActionPanel>{whole}</ActionPanel>}
        />
        {addTo && (
          <List.Item
            id="add"
            icon={Icon.Download}
            title={`Add ${what} to an Instance`}
            subtitle="In the newest versions that fit it"
            actions={<ActionPanel>{addTo}</ActionPanel>}
          />
        )}
        {fresh && (
          <List.Item
            id="new"
            icon={Icon.Plus}
            title={`New Instance with ${what}`}
            actions={<ActionPanel>{fresh}</ActionPanel>}
          />
        )}
      </List.Section>
      {(["mod", "resourcepack", "shader"] as const).map((kind) => (
        <List.Section key={kind} title={`${KIND_TITLES[kind]}s`}>
          {mods.filter((m) => m.project_type === kind).map(item)}
        </List.Section>
      ))}
    </List>
  );
}
