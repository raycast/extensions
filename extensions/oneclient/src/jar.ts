import { Zip, withZip } from "./zip";

export const LOADERS = ["Vanilla", "Forge", "NeoForge", "Quilt", "Fabric", "Ornithe"];
const [, FORGE, NEOFORGE, QUILT, FABRIC, ORNITHE] = LOADERS.keys();

export const KINDS = ["mod", "resourcepack", "shader", "datapack", "world", "modpack"] as const;
export type Kind = (typeof KINDS)[number];
export const KIND_TITLES: Record<Kind, string> = {
  mod: "Mod",
  resourcepack: "Resource Pack",
  shader: "Shader",
  datapack: "Data Pack",
  world: "World",
  modpack: "Modpack",
};

export interface Needs {
  loaders: number[];
  minecraft: string[];
  maven?: boolean;
}

export interface Metadata {
  ids: string[];
  name?: string;
  version?: string;
  needs: Needs[];
}

export interface Contents extends Metadata {
  kinds: Kind[];
  problem?: string;
}

const text = (value: unknown) => (typeof value === "string" && !value.includes("${") ? value : undefined);
const exactly = (version?: string) => (version && /^[\d.]+$/.test(version) ? [`[${version}]`] : []);
const texts = (value: unknown) => [value].flat().filter((v) => typeof v === "string");

const parse = (json: Buffer) =>
  JSON.parse(
    json
      .toString()
      .replace(/^\uFEFF/, "")
      .replace(/[\r\n\t]/g, " "),
  );

export function readFabric(json: Buffer): Metadata {
  const mod = parse(json);
  return {
    ids: texts(mod.id),
    name: text(mod.name),
    version: text(mod.version),
    needs: [{ loaders: [QUILT, FABRIC, ORNITHE], minecraft: texts(mod.depends?.minecraft) }],
  };
}

export function readQuilt(json: Buffer): Metadata {
  const { id, version, metadata, depends = [] } = parse(json).quilt_loader;
  const minecraft = [depends].flat().find((d) => d?.id === "minecraft")?.versions;
  return {
    ids: texts(id),
    name: text(metadata?.name),
    version: text(version),
    needs: [{ loaders: [QUILT], minecraft: texts(minecraft?.any ?? minecraft) }],
  };
}

export function readForge(toml: Buffer, loader: number): Metadata {
  const tables = toml
    .toString()
    .split(/[\r\n\u2028\u2029]/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("#"))
    .join("\n")
    .split(/^(?=\[)/m);
  const value = (table: string, key: string) =>
    text(table.match(new RegExp(`^${key}\\s*=\\s*(["'])(.*?)\\1`, "m"))?.[2]);
  const mods = tables.filter((t) => /^\[\[\s*mods\s*\]\]/.test(t));
  const minecraft = tables.find((t) => /^\[\[\s*dependencies/.test(t) && value(t, "modId") === "minecraft");
  const range = minecraft && value(minecraft, "versionRange");
  return {
    ids: mods.map((m) => value(m, "modId")).filter((id) => !!id) as string[],
    name: mods[0] && value(mods[0], "displayName"),
    version: mods[0] && value(mods[0], "version"),
    needs: [{ loaders: [loader], minecraft: range ? [range] : [], maven: true }],
  };
}

function readOldForge(json: Buffer): Metadata {
  const info = parse(json);
  const mods: Record<string, unknown>[] = [info.modList ?? info].flat();
  return {
    ids: mods.flatMap((m) => texts(m.modid)),
    name: text(mods[0]?.name),
    version: text(mods[0]?.version),
    needs: [{ loaders: [FORGE], minecraft: exactly(text(mods[0]?.mcversion)), maven: true }],
  };
}

function readModpack(json: Buffer): Metadata | undefined {
  const pack = parse(json);
  if (pack.manifestType && pack.manifestType !== "minecraftModpack") return undefined;
  const old = pack.minecraft?.modLoaders?.[0]?.id?.split("-")[0];
  const names = ["minecraft", "forge", "neoforge", "quilt-loader", "fabric-loader"];
  const loader = old
    ? ["minecraft", "forge", "neoforge", "quilt", "fabric"].indexOf(old)
    : names.findLastIndex((name) => pack.dependencies?.[name]);
  const minecraft = text(pack.dependencies?.minecraft ?? pack.minecraft?.version);
  return {
    ids: [],
    name: text(pack.name),
    version: text(pack.versionId ?? pack.version),
    needs: [{ loaders: [Math.max(loader, 0)], minecraft: exactly(minecraft), maven: true }],
  };
}

const MODS: [string, (file: Buffer) => Metadata][] = [
  ["fabric.mod.json", readFabric],
  ["quilt.mod.json", readQuilt],
  ["META-INF/neoforge.mods.toml", (toml) => readForge(toml, NEOFORGE)],
  ["META-INF/mods.toml", (toml) => readForge(toml, FORGE)],
  ["mcmod.info", readOldForge],
];

async function readMods({ names, read }: Pick<Zip, "names" | "read">) {
  const found: Metadata[] = [];
  let failed = false;
  for (const [name, parser] of MODS) {
    if (!names.includes(name)) continue;
    try {
      found.push(parser((await read(name))!));
    } catch {
      failed = true;
    }
  }
  return { found, failed };
}

export async function classify(zip: Pick<Zip, "names" | "read">): Promise<Contents> {
  const none: Contents = { kinds: [], ids: [], needs: [] };
  const has = (pattern: RegExp) => zip.names.some((name) => pattern.test(name));
  const { found, failed } = await readMods(zip);
  if (found.length || failed) {
    if (!has(/\.class$/) && has(/\.(java|kt)$/)) return { ...none, problem: "This is the mod's source code" };
    return {
      kinds: ["mod"],
      ids: [...new Set(found.flatMap((m) => m.ids))],
      name: found.find((m) => m.name)?.name,
      version: found.find((m) => m.version)?.version,
      needs: found.flatMap((m) => m.needs),
      problem: found.length ? undefined : "Its mod information can't be read",
    };
  }
  for (const name of ["modrinth.index.json", "manifest.json"]) {
    if (!zip.names.includes(name)) continue;
    const pack = await zip
      .read(name)
      .then((json) => json && readModpack(json))
      .catch(() => undefined);
    if (pack) return { ...pack, kinds: ["modpack"] };
  }
  if (has(/^([^/]+\/)?shaders\//)) return { ...none, kinds: ["shader"] };
  if (has(/^pack\.mcmeta$/)) {
    const kinds: Kind[] = [
      ...(has(/^assets\//) ? (["resourcepack"] as const) : []),
      ...(has(/^data\//) ? (["datapack"] as const) : []),
    ];
    if (kinds.length) return { ...none, kinds };
  }
  if (has(/^([^/]+\/)?level\.dat$/)) return { ...none, problem: "OneClient can't import worlds" };
  if (has(/^[^/]+\/pack\.mcmeta$/))
    return { ...none, problem: "The pack is inside another folder. Zip its contents instead" };
  if (has(/\.class$/)) return { ...none, kinds: ["mod"], problem: "It does not say which mod it is" };
  return { ...none, problem: "It is not a mod, pack, shader or modpack" };
}

export const readContents = (path: string) => withZip(path, classify);
