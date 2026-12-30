import { Action, closeMainWindow, environment, Icon, open } from "@raycast/api";
import { createDeeplink, executeSQL, showFailureToast } from "@raycast/utils";
import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { requireOneClient } from "./oneclient";
import { artPath, databasePath, gameDir } from "./paths";

export interface Instance {
  name: string;
  folder_name: string;
  kind: number;
  mc_version: string;
  cover_path: string | null;
  art?: string;
}

export async function getInstances(): Promise<Instance[]> {
  await requireOneClient();
  const instances = await executeSQL<Instance>(
    databasePath(),
    "SELECT name, folder_name, kind, mc_version, cover_path FROM clusters ORDER BY last_played DESC, name",
  );
  return instances.map((i) => ({ ...i, art: artPath(i.folder_name, i.mc_version, i.cover_path) }));
}

/** The version, unless the name already says it. */
export function versionLabel({ name, mc_version }: { name: string; mc_version: string }) {
  return name.split(" ").includes(mc_version) ? undefined : mc_version;
}

/** Instances can share a game folder, so this lists each folder once, with everything that uses it. */
export function byGameDir(instances: Instance[]) {
  const folders = new Map<string, Instance[]>();
  for (const instance of instances) {
    const folder = gameDir(instance.folder_name, instance.kind);
    folders.set(folder, [...(folders.get(folder) ?? []), instance]);
  }
  return [...folders];
}

export async function launch({ name, folder_name }: Instance) {
  try {
    if (process.platform === "darwin") {
      // macOS has no oneclient:// links. A second copy of the app passes the request to the one already open.
      const args = ["-n", "-b", "org.polyfrost.OneClient", "--args", "--launch", folder_name];
      await promisify(execFile)("/usr/bin/open", args);
    } else {
      await open(`oneclient://launch/${encodeURIComponent(folder_name)}`);
    }
    await closeMainWindow();
  } catch (error) {
    await showFailureToast(error, { title: `Could not launch ${name}` });
  }
}

export function CreateQuickLaunch({ instance }: { instance: Instance }) {
  const icon = environment.appearance === "dark" ? "extension-icon@dark.png" : "extension-icon.png";
  return (
    <Action.CreateQuicklink
      title="Create Quick Launch"
      quicklink={{
        name: `Launch ${instance.name}`,
        // Typed as a built-in icon, but a quicklink also takes the path of an image.
        icon: join(environment.assetsPath, icon) as Icon,
        link: createDeeplink({ command: "launch-instance", context: { folder: instance.folder_name } }),
      }}
    />
  );
}
