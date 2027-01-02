import { rm } from "node:fs/promises";
import { dirname } from "node:path";
import { download } from "./links";
import { withZip } from "./zip";

const KINDS = ["mod", "resourcepack", "shader"] as const;

export interface PackMod {
  id: string;
  title: string;
  description: string;
  icon_url: string | null;
  project_type: (typeof KINDS)[number];
}

interface Version {
  id: string;
  project_id: string;
  version_type: string;
  files: { url: string; filename: string; primary: boolean }[];
}

async function modrinth<T>(path: string) {
  const response = await fetch(`https://api.modrinth.com/v2/${path}`, {
    headers: { "User-Agent": "raycast/extensions (extensions/oneclient)" },
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) throw new Error(`Modrinth answered with ${response.status}`);
  return response.json() as Promise<T>;
}

async function latest(path: string) {
  const versions = await modrinth<Version[]>(`${path}?include_changelog=false`);
  return versions.find((v) => v.version_type === "release") ?? versions[0];
}

export async function fetchPack(project: string, wanted?: string) {
  const versions = `project/${encodeURIComponent(project)}/version`;
  const version = await (wanted ? modrinth<Version>(`${versions}/${encodeURIComponent(wanted)}`) : latest(versions));
  if (!version) throw new Error("It has no versions yet");
  const file = version.files.find((f) => f.primary) ?? version.files[0];
  const path = await download({ url: file.url, name: file.filename });
  try {
    return { version, pack: await readPack(path) };
  } finally {
    await rm(dirname(path), { recursive: true, force: true });
  }
}

export const readPack = (path: string) =>
  withZip(path, async (zip) => {
    const json = await zip.read("modrinth.index.json");
    if (!json) throw new Error("It is not a Modrinth modpack");
    const { name, dependencies, files } = JSON.parse(json.toString()) as {
      name: string;
      dependencies: Record<string, string>;
      files: { env?: { client?: string }; downloads: string[] }[];
    };
    if (!dependencies || !Array.isArray(files)) throw new Error("It is not a Modrinth modpack");
    const loader = ["fabric-loader", "quilt-loader", "neoforge", "forge"].find((l) => dependencies[l]) ?? "vanilla";
    const wanted = files.filter((f) => f.env?.client !== "unsupported");
    const projects = wanted.flatMap(
      (f) => f.downloads[0]?.match(/^https:\/\/cdn\.modrinth\.com\/data\/(\w+)\//)?.[1] ?? [],
    );
    return {
      name,
      minecraft: dependencies.minecraft,
      loader: loader.replace("-loader", ""),
      projects: [...new Set(projects)],
      elsewhere: wanted.length - projects.length,
    };
  });

export async function getPackMods(projects: string[]) {
  const found: PackMod[] = [];
  for (let i = 0; i < projects.length; i += 100) {
    const ids = JSON.stringify(projects.slice(i, i + 100));
    found.push(...(await modrinth<PackMod[]>(`projects?ids=${encodeURIComponent(ids)}`)));
  }
  return found.filter((m) => KINDS.includes(m.project_type)).sort((a, b) => a.title.localeCompare(b.title));
}
