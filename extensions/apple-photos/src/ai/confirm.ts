import { libraryFiles } from "../api/library";
import { systemLocale } from "../api/locale";
import { type Asset, assetKind, counted, formatDateTime } from "../api/model";

/** What the item is, for a sentence: `photo`, `screenshot`, `Live Photo`. */
export function itemNoun(asset: Asset): string {
  const kind = assetKind(asset);
  return kind === "Live Photo" ? kind : kind.toLowerCase();
}

/** One item in a confirmation: its filename and when it was taken, and its picture when Photos keeps one. */
export async function itemInfo(asset: Asset): Promise<{ info: { name: string; value: string }[]; image?: string }> {
  return {
    info: [
      { name: "Item", value: asset.filename },
      { name: "Taken", value: formatDateTime(asset.date, await systemLocale()) },
    ],
    image: libraryFiles(asset).thumbnail,
  };
}

/** Filenames listed in a confirmation, at most. */
const LISTED_ITEMS = 5;

/** The items by filename for a confirmation: the first few, then how many more. */
export function listItems(assets: Asset[]): string {
  const names = assets.slice(0, LISTED_ITEMS).map((asset) => asset.filename);
  const more = assets.length - names.length;
  return more > 0 ? `${names.join(", ")} and ${counted(more, "other")}` : names.join(", ");
}
