import { Action, environment, Icon } from "@raycast/api";
import { createDeeplink, executeSQL } from "@raycast/utils";
import { join } from "node:path";
import { LOADERS } from "./jar";
import { requireOneClient } from "./oneclient";
import { artPath, databasePath, gameDir } from "./paths";

export interface Instance {
  id: number;
  name: string;
  folder_name: string;
  kind: number;
  stage: number;
  mc_version: string;
  mc_loader: number;
  mc_loader_version: string | null;
  last_played: string | null;
  overall_played: number | null;
  cover_path: string | null;
  art?: string;
}

export async function getInstances(): Promise<Instance[]> {
  await requireOneClient();
  const instances = await executeSQL<Instance>(
    databasePath(),
    `SELECT id, name, folder_name, kind, stage, mc_version, mc_loader, mc_loader_version, last_played, overall_played,
       cover_path FROM clusters ORDER BY last_played DESC, name`,
  );
  return instances.map((i) => ({ ...i, art: artPath(i.folder_name, i.mc_version, i.cover_path) }));
}

export function versionLabel({ name, mc_version, mc_loader }: Pick<Instance, "name" | "mc_version" | "mc_loader">) {
  const said = name.toLowerCase().split(" ");
  return [mc_version, LOADERS[mc_loader]].filter((part) => part && !said.includes(part.toLowerCase())).join(" ");
}

export function keywords({ name, mc_version, mc_loader }: Instance) {
  return [name, mc_version, LOADERS[mc_loader] ?? ""];
}

export function byGameDir(instances: Instance[]) {
  const folders = new Map<string, Instance[]>();
  for (const instance of instances) {
    const folder = gameDir(instance.folder_name, instance.kind);
    folders.set(folder, [...(folders.get(folder) ?? []), instance]);
  }
  return [...folders];
}

export async function alsoIn({ id }: Instance) {
  const sharing = byGameDir(await getInstances()).find(([, group]) => group.some((i) => i.id === id))?.[1] ?? [];
  const others = sharing.filter((i) => i.id !== id).map((i) => i.name);
  return others.length ? ` These use the same folder and lose it too: ${others.join(", ")}.` : "";
}

export function InstanceQuicklink({ instance, command }: { instance: Instance; command: "launch" | "stop" }) {
  const icon = environment.appearance === "dark" ? "extension-icon@dark.png" : "extension-icon.png";
  const title = command === "launch" ? "Launch" : "Stop";
  return (
    <Action.CreateQuicklink
      title={`Create ${title} Quicklink`}
      quicklink={{
        name: `${title} ${instance.name}`,
        icon: join(environment.assetsPath, icon) as Icon,
        link: createDeeplink({ command: `${command}-instance`, context: { folder: instance.folder_name } }),
      }}
    />
  );
}
