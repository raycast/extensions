import { confirmAlert } from "@raycast/api";
import { copyFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { cluster, oneclient } from "./cli";
import { fit, madeFor } from "./compat";
import { Download, sha1, title } from "./downloads";
import { Instance } from "./instances";
import { Kind, KIND_TITLES } from "./jar";
import { conflicts, Content, hashes, replace } from "./packages";
import { withZip } from "./zip";

export interface Job {
  download: Download;
  kind: Kind;
  instance?: Instance;
  world?: string;
  replaces?: Content[];
}

export interface Result {
  job: Job;
  error?: string;
}

function replaced({ download, instance, replaces = [] }: Job, installed: Content[]) {
  if (!instance) return [];
  const same = conflicts(download.contents.ids, download.hash, instance, installed);
  return [...new Map([...same, ...replaces].map((c) => [c.hash ?? c.path, c])).values()].filter(
    (c) => c.enabled && c.hash !== download.hash,
  );
}

function olderBuilds({ download, instance }: Job, old: Content[], installed: Content[]) {
  const { ids } = download.contents;
  if (!old.some((c) => c.ids.some((id) => ids.includes(id)))) return [];
  return installed.filter(
    (c) =>
      c.instance.id === instance?.id &&
      !c.enabled &&
      c.hash &&
      c.hash !== download.hash &&
      c.ids.length > 0 &&
      c.ids.every((id) => ids.includes(id)),
  );
}

const overwritten = ({ download, instance, world, replaces = [] }: Job, installed: Content[]) =>
  installed.filter(
    (c) =>
      world &&
      c.kind === "datapack" &&
      c.instance.id === instance?.id &&
      c.world === world &&
      (c.file === basename(download.path) || replaces.some((r) => r.path === c.path)),
  );

export function warnings(jobs: Job[], installed: Content[]) {
  return jobs.flatMap((job) => {
    const { download, instance, kind, world } = job;
    if (!instance) return [];
    const { contents } = download;
    const name = title(download);
    const lost = replaced(job, installed)
      .filter((c) => c.ids.some((id) => contents.ids.includes(id)))
      .flatMap((c) => c.ids.filter((id) => !contents.ids.includes(id)));
    return [
      ...(contents.problem ? [`${name}: ${contents.problem}.`] : []),
      ...(fit({ ...contents, kinds: [kind] }, instance) === "no"
        ? [`${name} is made for ${madeFor(contents) || "another version"}, not ${instance.name}.`]
        : []),
      ...(lost.length ? [`${instance.name} also loses ${lost.join(", ")}, which ${name} does not have.`] : []),
      ...overwritten(job, installed).map((old) => `${old.file} moves from ${world} to the Trash.`),
    ];
  });
}

export async function confirmInstall(jobs: Job[], installed: Content[]) {
  const found = warnings(jobs, installed);
  if (!found.length) return true;
  return confirmAlert({
    title: "Install anyway?",
    message: found.join("\n"),
    primaryAction: { title: "Install Anyway" },
  });
}

async function addDataPack({ download, instance, world }: Job, old: Content[]) {
  const add = (path: string) => cluster(instance!, "world", "datapack", "add", "--", world!, path);
  const backup = await mkdtemp(join(tmpdir(), "oneclient-"));
  const removed: string[] = [];
  try {
    for (const { path, file } of old) {
      const copy = join(backup, file);
      await copyFile(path, copy);
      await cluster(instance!, "world", "datapack", "rm", "--", world!, file);
      removed.push(copy);
    }
    await add(download.path);
  } catch (error) {
    try {
      for (const copy of removed) await add(copy);
    } catch {
      throw new Error(`${(error as Error).message}. The previous data pack is in the Trash`);
    }
    throw error;
  } finally {
    await rm(backup, { recursive: true, force: true });
  }
}

export async function install(job: Job, installed: Content[]) {
  const { download, kind, instance, world } = job;
  const { path, hash } = download;
  await withZip(path, (zip) => zip.verify());
  if ((await sha1(path)) !== hash) throw new Error("The file changed since it was checked. Refresh and try again");
  if (kind === "modpack") {
    await (instance ? cluster(instance, "modpack", "add", path) : oneclient("import", "file", path));
  } else if (!instance) {
    throw new Error(`A ${KIND_TITLES[kind].toLowerCase()} needs an instance`);
  } else if (world) {
    await addDataPack(job, overwritten(job, installed));
  } else {
    const old = replaced(job, installed);
    await replace(instance, hashes(old), hash, async () => {
      await cluster(instance, "package", "import", "--kind", kind, path);
      await cluster(instance, "package", "enable", hash);
    });
    const older = olderBuilds(job, old, installed);
    if (older.length) await cluster(instance, "package", "rm", ...hashes(older)).catch(() => {});
  }
}

export async function installAll(jobs: Job[], installed: Content[], onStart?: (job: Job, i: number) => void) {
  const results: Result[] = [];
  for (const [i, job] of jobs.entries()) {
    onStart?.(job, i);
    results.push(
      await install(job, installed).then(
        () => ({ job }),
        (e: Error) => ({ job, error: e.message }),
      ),
    );
  }
  return results;
}

export const target = ({ instance, world }: Job) =>
  instance ? [instance.name, world].filter(Boolean).join(" · ") : "a new instance";
