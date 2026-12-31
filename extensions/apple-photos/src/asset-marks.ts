import { Color, Icon, type Image } from "@raycast/api";

import type { LibraryFiles } from "./api/library";
import { type Asset, formatDuration } from "./api/model";

/**
 * One of an item's marks: an icon with what it means, and a video's length beside it. The same
 * object fits a grid item's accessory, a list item's and a widget item's.
 */
export type Mark = { icon: Image.ImageLike; tooltip: string; text?: string };

const FAVORITE: Mark = { icon: { source: Icon.Heart, tintColor: Color.Red }, tooltip: "Favorite" };
const VIDEO: Mark = { icon: Icon.Video, tooltip: "Video" };
const SCREENSHOT: Mark = { icon: Icon.Desktop, tooltip: "Screenshot" };

/** Photos' own thumbnail of the item, else an icon for what it is. */
export const thumbnailIcon = (asset: Asset, files: LibraryFiles): Image.ImageLike =>
  files.thumbnail ?? (asset.kind === "video" ? Icon.Video : Icon.Image);

/**
 * A grid item's one mark: the heart first, as in Photos. A favorite video keeps its length as the
 * subtitle, which says it is a video.
 */
export function badge(asset: Asset): Mark | undefined {
  if (asset.favorite) return FAVORITE;
  if (asset.kind === "video") return VIDEO;
  if (asset.screenshot) return SCREENSHOT;
  return undefined;
}

/** Each mark that applies, where there is room for several: the heart, then a video with its length or a screenshot. */
export function marks(asset: Asset): Mark[] {
  const found: Mark[] = asset.favorite ? [FAVORITE] : [];
  if (asset.kind === "video") found.push({ ...VIDEO, text: formatDuration(asset.duration) });
  else if (asset.screenshot) found.push(SCREENSHOT);
  return found;
}
