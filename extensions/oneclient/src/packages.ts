import { Alert, confirmAlert } from "@raycast/api";
import { executeSQL } from "@raycast/utils";
import { existsSync } from "node:fs";
import { copyFile, mkdtemp, readdir, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { cluster, runOnce, whenFree } from "./cli";
import { mapSome, remember, sha1 } from "./downloads";
import { alsoIn, byGameDir, getInstances, Instance } from "./instances";
import { Contents, Kind, KIND_TITLES, KINDS, Metadata, readContents } from "./jar";
import { databasePath, dataDir } from "./paths";
import { inTurn } from "./turn";

export interface Content extends Metadata {
  instance: Instance;
  kind: Kind;
  name: string;
  path: string;
  file: string;
  enabled: boolean;
  hash?: string;
  world?: string;
  icon?: string;
  project?: string;
  update?: string;
}

interface Row {
  cluster_id: number;
  hash: string;
  enabled: number;
  content_type: number;
  path: string;
  file: string;
  name: string | null;
  version: string | null;
  icon: string | null;
  project: string | null;
  update: string | null;
}

let last: Promise<unknown> = Promise.resolve();

export function inOrder<T>(work: () => Promise<T>): Promise<T> {
  const next = last.then(() => inTurn(work, () => {}, undefined, "changing"));
  last = next.catch(() => {});
  return next;
}

const metadata = (path: string, key: string): Promise<Contents> =>
  remember(key, () => readContents(path)).catch(() => ({ kinds: [], ids: [], needs: [] }));

async function getPackages(instances: Instance[]): Promise<Content[]> {
  const rows = await executeSQL<Row>(
    databasePath(),
    `SELECT ca.cluster_id, ca.hash, ca.enabled, a.content_type, a.path, ca.cluster_file_name AS file, m.name,
       r.display_version AS version, m.icon_url AS icon, r.project_id AS project, u.latest_version_name AS "update"
     FROM cluster_artifacts ca
     JOIN artifacts a ON a.hash = ca.hash
     LEFT JOIN provider_releases r ON r.hash = ca.hash
     LEFT JOIN package_metadata m ON (m.provider = r.provider AND m.project_id = r.project_id) OR m.project_id = ca.hash
     LEFT JOIN browser_package_updates u ON u.cluster_id = ca.cluster_id AND u.hash = ca.hash AND u.skipped = 0
     WHERE ca.cluster_id IN (${instances.map((i) => i.id).join(", ")})
     GROUP BY ca.cluster_id, ca.hash`,
  );
  return mapSome(rows, async (row) => {
    const path = join(dataDir(), row.path);
    const { ids, name, version, needs } = await metadata(path, row.hash);
    return {
      instance: instances.find((i) => i.id === row.cluster_id)!,
      kind: KINDS[row.content_type] ?? "mod",
      name: name ?? row.name ?? row.file,
      version: version ?? row.version ?? undefined,
      ids,
      needs,
      path,
      file: row.file,
      enabled: !!row.enabled,
      hash: row.hash,
      icon: row.icon ?? undefined,
      project: row.project ?? undefined,
      update: row.update ?? undefined,
    };
  });
}

export async function getWorlds(instances: Instance[]): Promise<Content[]> {
  const found = await mapSome(byGameDir(instances), async ([game, sharing]) => {
    const saves = join(game, "saves");
    const worlds = await readdir(saves).catch(() => []);
    const rows = await mapSome(worlds, async (world) => {
      const path = join(saves, world);
      if (!(await stat(join(path, "level.dat")).catch(() => undefined))) return [];
      const packs = (await readdir(join(path, "datapacks")).catch(() => [])).filter((f) => /\.zip$/i.test(f));
      const shared = { ids: [], needs: [], enabled: true, world };
      return [
        { ...shared, kind: "world" as const, name: world, file: world, path },
        ...packs.map((file) => ({
          ...shared,
          kind: "datapack" as const,
          name: file,
          file,
          path: join(path, "datapacks", file),
        })),
      ];
    });
    return sharing.flatMap((instance) => rows.flat().map((row) => ({ ...row, instance })));
  });
  return found.flat();
}

export async function getContent(instances: Instance[]): Promise<Content[]> {
  const [packages, worlds] = await Promise.all([getPackages(instances), getWorlds(instances)]);
  return [...packages, ...worlds].sort(
    (a, b) => a.name.localeCompare(b.name) || Number(b.enabled) - Number(a.enabled) || a.file.localeCompare(b.file),
  );
}

export function conflicts(ids: string[], hash: string, instance: Instance, installed: Content[]) {
  return installed.filter(
    (c) =>
      c.instance.id === instance.id && c.enabled && c.hash && c.hash !== hash && c.ids.some((i) => ids.includes(i)),
  );
}

export const hashes = (contents: Content[]) => contents.flatMap((c) => c.hash ?? []);

export async function turnOff({ name, instance }: Pick<Content, "name" | "instance">, all: string[]) {
  try {
    await cluster(instance, "package", "disable", ...all);
  } catch (error) {
    const { message } = error as Error;
    const needed = message.match(/needed by (.+?), add --with-dependents/)?.[1];
    const warning = message.match(/^.+\n([\s\S]+)\nadd --force to turn it off anyway$/)?.[1];
    if (!needed && !warning) throw error;
    const confirmed = await confirmAlert({
      title: `Turn off ${name}?`,
      message: needed
        ? `These need it and will be turned off too: ${needed}`
        : `${warning}\n\nMods that need it are turned off too.`,
      primaryAction: { title: "Turn Off" },
    });
    if (!confirmed) return false;
    await cluster(instance, "package", "disable", "--with-dependents", ...(warning ? ["--force"] : []), ...all);
  }
}

async function getState({ id }: Instance) {
  const rows = await executeSQL<{ hash: string; enabled: number }>(
    databasePath(),
    `SELECT hash, enabled FROM cluster_artifacts WHERE cluster_id = ${id}`,
  );
  return new Map(rows.map((row) => [row.hash, !!row.enabled]));
}

export async function replace(instance: Instance, old: string[], hash: string, add: () => Promise<unknown>) {
  const before = await getState(instance);
  try {
    if (old.length) await cluster(instance, "package", "disable", "--force", ...old);
    await add();
    const after = await getState(instance);
    if (!after.get(hash)) throw new Error("OneClient did not turn it on");
    if (old.some((o) => after.get(o))) throw new Error("OneClient did not turn the previous version off");
  } catch (error) {
    const { message } = error as Error;
    try {
      const now = await getState(instance);
      if (!before.get(hash) && now.get(hash)) await cluster(instance, "package", "disable", "--force", hash);
      const wereOn = old.filter((o) => before.get(o));
      if (wereOn.length) await cluster(instance, "package", "enable", ...wereOn);
    } catch {
      const now = await getState(instance);
      if (old.some((o) => before.get(o) && !now.get(o)))
        throw new Error(`${message}. The previous version is off now, turn it on in Manage Content`);
    }
    throw error;
  }
}

async function undoAdd(instance: Instance, added: string[], error: Error): Promise<never> {
  await cluster(instance, "package", "disable", "--force", ...added).catch(() => {
    throw new Error(`${error.message}. Both versions may be on now, turn one off in Manage Content`);
  });
  throw error;
}

export function turnOn(content: Content, installed: Content[]) {
  const { ids, instance, project } = content;
  const hash = content.hash!;
  const others = installed.filter(
    (c) => project && c.project === project && c.instance.id === instance.id && c.enabled && c.hash !== hash,
  );
  const old = new Set(hashes([...conflicts(ids, hash, instance, installed), ...others]));
  return replace(instance, [...old], hash, () => cluster(instance, "package", "enable", hash));
}

export async function addPackage(instance: Instance, ...sources: string[]) {
  const before = await getState(instance);
  const failed = await cluster(instance, "package", "add", ...sources).then(
    (): string[] => [],
    (error: Error) => {
      const some = error.message.match(/not added: (.+)$/)?.[1].split(", ") ?? sources;
      if (some.length >= sources.length) throw error;
      return some;
    },
  );
  const installed = await getContent([instance]);
  const pinned = sources.some((source) => /\/(version|files)\/[^/]/.test(source));
  const added = installed.filter((c) => c.hash && (c.enabled ? !before.get(c.hash) : pinned && !before.has(c.hash)));
  if (pinned && !added.length)
    throw new Error(`That version is already in ${instance.name}. If it is off, turn it on in Manage Content`);
  for (const c of added) {
    if (!c.enabled) await turnOn(c, installed);
    else if (conflicts(c.ids, c.hash!, instance, installed).length)
      await turnOn(c, installed).catch((error) => undoAdd(instance, [c.hash!], error));
  }
  return failed;
}

export async function replaceDataPacks(
  instance: Instance,
  world: string,
  old: Pick<Content, "path" | "file">[],
  add: () => Promise<unknown>,
) {
  const backup = await mkdtemp(join(tmpdir(), "oneclient-"));
  const removed: { copy: string; path: string }[] = [];
  try {
    for (const { path, file } of old) {
      const copy = join(backup, file);
      await copyFile(path, copy);
      removed.push({ copy, path });
      await cluster(instance, "world", "datapack", "rm", "--", world, file);
    }
    await add();
  } catch (error) {
    try {
      for (const { copy, path } of removed)
        if (!existsSync(path)) await cluster(instance, "world", "datapack", "add", "--", world, copy);
    } catch {
      throw new Error(`${(error as Error).message}. The previous data pack is in the Trash`);
    }
    throw error;
  } finally {
    await rm(backup, { recursive: true, force: true });
  }
}

async function keepOthers(instance: Instance, world: string, replaced: string, add: () => Promise<unknown>) {
  const backup = await mkdtemp(join(tmpdir(), "oneclient-"));
  try {
    const others = (await getWorlds([instance])).filter(
      (c) => c.kind === "datapack" && c.world === world && c.path !== replaced,
    );
    for (const { path, file } of others) await copyFile(path, join(backup, file));
    await add();
    for (const { path, file } of others) {
      const copy = join(backup, file);
      if ((await sha1(path).catch(() => "")) === (await sha1(copy))) continue;
      await copyFile(copy, path);
      throw new Error(`${file} is already in ${world}. Replace that one instead`);
    }
  } finally {
    await rm(backup, { recursive: true, force: true });
  }
}

export async function swap(
  { instance, kind, hash, path, world, file, name }: Content,
  { url, ...link }: { url: string; kind: Kind },
) {
  const oneClientPicksFile =
    kind === "mod" ? link.kind === "datapack" : kind === "datapack" && !hash && link.kind === "mod";
  if (link.kind !== kind && !oneClientPicksFile) {
    throw new Error(`It is a ${KIND_TITLES[link.kind].toLowerCase()}, not a ${KIND_TITLES[kind].toLowerCase()}`);
  }
  const active = async () =>
    new Set((await getContent([instance])).filter((c) => c.enabled).map((c) => c.hash ?? c.path));
  if (!hash) {
    const confirmed = await confirmAlert({
      title: `Replace ${name} in ${world}?`,
      message: `${file} moves from ${world} to the Trash.${await alsoIn(instance)}`,
      primaryAction: { title: "Replace", style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) return false;
  }
  const before = await active();
  const checkNew = async () => {
    const after = await active();
    if ([...after].every((key) => before.has(key))) throw new Error("It is already installed");
    return after;
  };
  if (!hash) {
    const old = await sha1(path);
    before.delete(path);
    return replaceDataPacks(instance, world!, [{ path, file }], async () => {
      await keepOthers(instance, world!, path, () => cluster(instance, "package", "add", "--world", world!, url));
      const after = await checkNew();
      if (after.has(path) && (await sha1(path)) === old) throw new Error("It is already installed");
    });
  }
  await addPackage(instance, url);
  const after = await checkNew();
  if (!after.has(hash)) return;
  await cluster(instance, "package", "disable", "--force", hash).catch(async (error) => {
    if (!(await getState(instance)).get(hash)) return;
    const added = [...after].filter((key) => !before.has(key));
    await undoAdd(instance, added, error);
  });
}

export async function remove(contents: Content[], name = contents[0].name) {
  const [{ version, instance, kind, hash, world, file }] = contents;
  const several = contents.length > 1;
  const builds = contents.map((c) => [c.name, c.version, !c.enabled && "(off)"].filter(Boolean).join(" "));
  const more = builds.length - 10;
  const others = hash ? "" : await alsoIn(instance);
  const confirmed = await confirmAlert({
    title: `Delete ${several ? name : [name, version].filter(Boolean).join(" ")} from ${instance.name}?`,
    message:
      kind === "world"
        ? `The world moves to the Trash with everything in it.${others}`
        : !hash
          ? `It moves from ${world} to the Trash.${others}`
          : [
              ...(several ? [...builds.slice(0, 10), ...(more > 0 ? [`and ${more} more`] : []), ""] : []),
              "You can't undo this. Settings stay.",
            ].join("\n"),
    primaryAction: { title: "Delete", style: Alert.ActionStyle.Destructive },
  });
  if (!confirmed) return false;
  if (kind === "world") return void (await cluster(instance, "world", "rm", "--yes", "--", world!));
  if (!hash) return void (await cluster(instance, "world", "datapack", "rm", "--", world!, file));
  return deletePackages(instance, contents, name);
}

async function alsoLost(instance: Instance, contents: Content[]) {
  const sharing = byGameDir(await getInstances()).find(([, group]) => group.some((i) => i.id === instance.id))?.[1];
  const others = await mapSome(
    (sharing ?? []).filter((i) => i.id !== instance.id),
    async (i) => ({
      name: i.name,
      has: await getState(i),
    }),
  );
  return contents.flatMap(({ name, version, hash }) => {
    const names = others.filter(({ has }) => has.has(hash!)).map((o) => o.name);
    return names.length ? [`${[name, version].filter(Boolean).join(" ")}: also in ${names.join(", ")}`] : [];
  });
}

async function deletePackages(instance: Instance, contents: Content[], name: string) {
  const rm = (...flags: string[]) =>
    runOnce(["cluster", String(instance.id), "package", "rm", ...flags, ...hashes(contents)]);
  for (let agreed = ""; ;) {
    let lost: string[] = [];
    try {
      await whenFree(async () => {
        const now = await getState(instance);
        const on = contents.find((c) => !c.enabled && now.get(c.hash!));
        if (on) throw new Error(`${on.name} was turned on in the meantime. Nothing was deleted`);
        lost = await alsoLost(instance, contents);
        await rm().catch((error: Error) => {
          if (!agreed || [error.message, ...lost].join("\n") !== agreed) throw error;
          return rm("--yes");
        });
      });
      return;
    } catch (error) {
      const { message } = error as Error;
      if (!message.includes("--yes")) throw error;
      const everywhere = await confirmAlert({
        title: `Delete ${name} from all of them?`,
        message: lost.length
          ? `These are in a game folder that other instances use:\n${lost.join("\n")}`
          : message.replace(/\s*Run again with --yes.*$/s, ""),
        primaryAction: { title: "Delete from All", style: Alert.ActionStyle.Destructive },
      });
      if (!everywhere) return false;
      agreed = [message, ...lost].join("\n");
    }
  }
}
