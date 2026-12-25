import { Icon, Image } from "@raycast/api";

export const CDN_BASE = "https://cdn.warframestat.us/img";

const FISSURE_TIER_IMAGES: Record<string, string> = {
  Lith: "RelicLithD.png",
  Meso: "RelicMesoD.png",
  Neo: "RelicNeoD.png",
  Axi: "RelicAxiD.png",
  Requiem: "RelicImmortalD.png",
  Omnia: "SteelEssence.png",
};

export function cdnImageUrl(imageName: string | undefined | null): string | undefined {
  if (!imageName) {
    return undefined;
  }

  const trimmed = imageName.trim();
  if (!trimmed) {
    return undefined;
  }

  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }

  return `${CDN_BASE}/${trimmed.replace(/^\//, "")}`;
}

export function imageSource(
  imageName: string | undefined | null,
  fallback: Image.ImageLike = Icon.Image,
): Image.ImageLike {
  return cdnImageUrl(imageName) ?? fallback;
}

export function itemImageSource(
  item: { imageName?: string } | undefined | null,
  fallback: Image.ImageLike = Icon.Image,
): Image.ImageLike {
  return imageSource(item?.imageName, fallback);
}

export function fissureTierImageSource(tier: string | undefined, isHard = false): Image.ImageLike {
  if (!tier) {
    return isHard ? Icon.Bolt : Icon.Circle;
  }

  const file = FISSURE_TIER_IMAGES[tier];
  if (file) {
    return cdnImageUrl(file) ?? (isHard ? Icon.Bolt : Icon.Circle);
  }

  return isHard ? Icon.Bolt : Icon.Circle;
}

/** Detail markdown image sizes (Raycast only honors pixel `raycast-width` / `raycast-height`). */
export const DETAIL_HERO_WIDTH = 240;

export function withRaycastImageSize(
  url: string,
  options: { width?: number; height?: number } = { width: DETAIL_HERO_WIDTH },
): string {
  const params = new URLSearchParams();
  if (typeof options.width === "number" && options.width > 0) {
    params.set("raycast-width", String(Math.round(options.width)));
  }
  if (typeof options.height === "number" && options.height > 0) {
    params.set("raycast-height", String(Math.round(options.height)));
  }

  const query = params.toString();
  if (!query) {
    return url;
  }

  return url.includes("?") ? `${url}&${query}` : `${url}?${query}`;
}

export function markdownImage(
  alt: string,
  imageName: string | undefined | null,
  options: { width?: number; height?: number } = { width: DETAIL_HERO_WIDTH },
): string | undefined {
  const url = cdnImageUrl(imageName);
  if (!url) {
    return undefined;
  }

  return `![${alt}](${withRaycastImageSize(url, options)})`;
}
