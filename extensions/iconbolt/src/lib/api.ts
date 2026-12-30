import {
  type IconRef,
  type IconSet,
  type SetCredits,
  iconAPIURL,
  setAPIURL,
  setsAPIURL,
  slugFromSVGURL,
  svgURL,
} from "./icons";

export const offlineMessage = "Could not reach Iconbolt. Check your internet connection.";

export interface IconDetails {
  iconset: SetCredits & { style: { name: string } };
  /** The SVG's URL, and those of the other formats by pixel size. */
  download: { svg: string; png: Record<string, string>; [format: string]: string | Record<string, string> };
}

const failOffline = () => {
  throw new Error(offlineMessage);
};

async function request<T>(url: string, read: (response: Response) => Promise<T>): Promise<T> {
  const response = await fetch(url, { signal: AbortSignal.timeout(20_000) }).catch(failOffline);
  if (response.status === 404) throw new Error("This is no longer on Iconbolt.");
  if (!response.ok) throw new Error("Iconbolt is temporarily unavailable. Please try again later.");
  // The connection can also break off halfway through the answer.
  return read(response).catch(failOffline);
}

export const getJSON = <T>(url: string) => request(url, (response) => response.json() as Promise<T>);

export async function getIconSets(): Promise<IconSet[]> {
  const { iconsets } = await getJSON<{
    iconsets: {
      name: string;
      slug: string;
      icons_count: number;
      featured: boolean;
      style: { url: string };
      preview: string[];
    }[];
  }>(setsAPIURL);
  return iconsets.map((set) => ({
    name: set.name,
    slug: set.slug,
    style: set.style.url.split("/").pop() ?? "",
    count: set.icons_count,
    featured: set.featured,
    preview: set.preview.map(slugFromSVGURL),
  }));
}

export async function getSetIcons(set: string): Promise<IconRef[]> {
  const { icons } = await getJSON<{ icons: { name: string; slug: string }[] }>(setAPIURL(set));
  return icons.map(({ name, slug }) => ({ name, slug, set }));
}

export const getIconDetails = (icon: IconRef) => getJSON<IconDetails>(iconAPIURL(icon));

export const getSVG = (icon: IconRef) => request(svgURL(icon), (response) => response.text());

export const getFile = (url: string) => request(url, async (response) => Buffer.from(await response.arrayBuffer()));
