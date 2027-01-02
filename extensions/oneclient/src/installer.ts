import { confirmAlert } from "@raycast/api";
import { basename } from "node:path";
import { cluster, oneclient } from "./cli";
import { fit, madeFor } from "./compat";
import { Download, sha1, title } from "./downloads";
import { alsoIn, Instance } from "./instances";
import { Kind, KIND_TITLES } from "./jar";
import { conflicts, Content, getContent, getWorlds, hashes, replace, replaceDataPacks } from "./packages";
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
      ...(kind === "modpack"
        ? [`${name} adds its mods and settings to ${instance.name}. An added modpack with the same name is replaced.`]
        : []),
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
  for (const job of jobs) {
    if (overwritten(job, installed).length) found.push((await alsoIn(job.instance!)).trim());
    if (job.kind === "modpack" && job.instance) found.push((await alsoIn(job.instance, "change")).trim());
  }
  if (!found.length) return true;
  return confirmAlert({
    title: "Install anyway?",
    message: [...new Set(found)].filter(Boolean).join("\n"),
    primaryAction: { title: "Install Anyway" },
  });
}

async function addDataPack(job: Job, installed: Content[]) {
  const { download, instance, world } = job;
  const agreed = overwritten(job, installed).map((c) => c.path);
  const old = overwritten(job, await getWorlds([instance!]));
  const added = old.find((c) => !agreed.includes(c.path));
  if (added) throw new Error(`${added.file} was added to ${world} in the meantime. Nothing was replaced`);
  await replaceDataPacks(instance!, world!, old, () =>
    cluster(instance!, "world", "datapack", "add", "--", world!, download.path),
  );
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
    await addDataPack(job, installed);
  } else {
    const now = await getContent([instance]);
    const agreed = warnings([job], installed);
    if (warnings([job], now).some((warning) => !agreed.includes(warning)))
      throw new Error(`${instance.name} changed in the meantime. Nothing was replaced`);
    const old = replaced(job, now);
    await replace(instance, hashes(old), hash, async () => {
      await cluster(instance, "package", "import", "--kind", kind, path);
      await cluster(instance, "package", "enable", hash);
    });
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
