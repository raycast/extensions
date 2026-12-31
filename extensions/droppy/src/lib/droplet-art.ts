import { Icon, Image } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { existsSync } from "node:fs";
import path from "node:path";
import { findDroppyApp } from "./droppy";
import { Muted, tinted } from "./theme";

/** The public Droplet Store catalog: each published droplet's rendered icon. */
const CATALOG_URL = "https://getdroppy.app/functions/v1/droplet-catalog";
/** The Store's editorial media: real captures of each droplet, the same the Droplet Store shows. */
const MEDIA_URL = "https://dl.getdroppy.app/site-assets/store-media/manifest.json";
/** Droppy's own icon files for built-in droplets, one folder per droplet id. */
const BUNDLED_ICONS = "Contents/Resources/ExtensionMedia/DropletIcons";
const RELEASE_APP = "/Applications/Droppy.app";

export type DropletArt = {
  /** Droplet id to its rendered icon address. */
  icons: Record<string, string>;
  /** Droplet id to its first Store image (or a video's poster). */
  media: Record<string, { url: string; alt: string }>;
  /** Droppy builds whose bundle carries built-in droplet icons. */
  bundles: string[];
};

type CatalogResponse = { droplets?: { id: string; icon_url?: string | null }[] };
type MediaResponse = {
  entries?: Record<string, { media?: { kind: "image" | "video"; url: string; posterURL?: string; alt?: string }[] }>;
};

async function fetchJSON<T>(url: string): Promise<T | undefined> {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(8000) });
    return response.ok ? ((await response.json()) as T) : undefined;
  } catch {
    return undefined;
  }
}

async function loadArt(): Promise<DropletArt> {
  const [catalog, manifest, running] = await Promise.all([
    fetchJSON<CatalogResponse>(CATALOG_URL),
    fetchJSON<MediaResponse>(MEDIA_URL),
    findDroppyApp(),
  ]);
  const icons: Record<string, string> = {};
  for (const droplet of catalog?.droplets ?? []) {
    if (droplet.icon_url?.startsWith("https://")) icons[droplet.id] = droplet.icon_url;
  }
  const media: DropletArt["media"] = {};
  for (const [id, entry] of Object.entries(manifest?.entries ?? {})) {
    const image = entry.media?.find((item) => item.kind === "image") ?? entry.media?.[0];
    const url = image?.kind === "video" ? image.posterURL : image?.url;
    if (url?.startsWith("https://")) media[id] = { url, alt: image?.alt ?? "" };
  }
  const bundles = [...new Set([running, RELEASE_APP].filter((app): app is string => !!app))].filter((app) =>
    existsSync(path.join(app, BUNDLED_ICONS)),
  );
  return { icons, media, bundles };
}

/** Icons and Store media for droplets, cached between launches. */
export function useDropletArt(): DropletArt | undefined {
  const { data } = useCachedPromise(loadArt, [], { keepPreviousData: true });
  return data;
}

/** A droplet's own icon: the Store's rendered one, Droppy's bundled file, or a raindrop while neither is known. */
export function dropletIcon(id: string, art: DropletArt | undefined, enabled = true): Image.ImageLike {
  const remote = art?.icons[id];
  if (remote) return { source: remote, fallback: Icon.Raindrop };
  for (const bundle of art?.bundles ?? []) {
    const folder = path.join(bundle, BUNDLED_ICONS, id);
    const light = path.join(folder, "default.webp");
    if (!existsSync(light)) continue;
    const dark = path.join(folder, "dark.webp");
    return { source: existsSync(dark) ? { light, dark } : light, fallback: Icon.Raindrop };
  }
  return enabled ? tinted(Icon.Raindrop) : { source: Icon.Raindrop, tintColor: Muted };
}

/** The droplet's Store capture as a Markdown image, sized for the detail pane. */
export function dropletMediaMarkdown(id: string, art: DropletArt | undefined, height = 150): string | undefined {
  const media = art?.media[id];
  if (!media) return undefined;
  const alt = media.alt.replace(/[[\]]/g, "").slice(0, 120);
  return `![${alt}](${media.url}?raycast-height=${height})`;
}
