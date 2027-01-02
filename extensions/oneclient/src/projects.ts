import { runCli } from "./cli";
import { Instance } from "./instances";
import { LOADERS } from "./jar";
import { looksLikeLink } from "./links";

const KINDS = ["mod", "resourcepack", "shader", "modpack"] as const;

export const PROVIDERS = { modrinth: "Modrinth", curseforge: "CurseForge" };
export type Provider = keyof typeof PROVIDERS;

const CURSEFORGE_PAGES = { mod: "mc-mods", resourcepack: "texture-packs", shader: "shaders", modpack: "modpacks" };

export interface Project {
  id: string;
  slug: string;
  provider: (typeof PROVIDERS)[Provider];
  name: string;
  summary: string;
  author: string;
  icon_url: string | null;
  downloads: number;
  content_type: (typeof KINDS)[number];
  loaders: string[];
  game_versions: string[];
}

export async function searchProjects(provider: Provider, query: string, instance?: Instance, signal?: AbortSignal) {
  if (looksLikeLink(query)) return [];
  const found = new Map<string, Project>();
  for (const kind of KINDS) {
    if (instance && kind === "modpack") continue;
    if (instance && kind === "mod" && provider === "curseforge" && isOrnithe(instance)) continue;
    const only = instance ? ["--cluster", String(instance.id)] : [];
    const limit = kind === "mod" ? "8" : "4";
    const args = ["package", "search", "--json", "--provider", provider, "--kind", kind, "--limit", limit, ...only];
    for (const project of JSON.parse(await runCli([...args, "--", query], 30_000, undefined, signal)) as Project[])
      found.set(project.id, project);
  }
  return bestFirst([...found.values()], query);
}

const plain = (text: string) =>
  text
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

export function bestFirst<T extends Pick<Project, "name" | "slug" | "downloads">>(projects: T[], query: string) {
  const wanted = plain(query);
  const match = ({ name, slug }: T) => {
    if ([name, slug].some((text) => plain(text) === wanted)) return 2;
    return wanted.split(" ").every((word) => plain(name).includes(word)) ? 1 : 0;
  };
  return projects.sort((a, b) => match(b) - match(a) || b.downloads - a.downloads);
}

const isOrnithe = ({ mc_loader }: Instance) => LOADERS[mc_loader] === "Ornithe";

export const projectUrl = ({ provider, content_type, slug }: Project) =>
  provider === "CurseForge"
    ? `https://www.curseforge.com/minecraft/${CURSEFORGE_PAGES[content_type]}/${slug}`
    : `https://modrinth.com/${content_type}/${slug}`;

export function fitsProject({ provider, content_type, loaders, game_versions }: Project, instance: Instance) {
  if (provider === "CurseForge") return content_type !== "mod" || !isOrnithe(instance);
  return (
    game_versions.includes(instance.mc_version) &&
    (content_type !== "mod" || loaders.includes(LOADERS[instance.mc_loader]))
  );
}
