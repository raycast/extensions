import type { Tool } from "@raycast/api";

import { counted } from "../api/model";
import { setFavorite } from "../api/photos-app";
import { listItems } from "../ai/confirm";
import { fields, parseFlag, parseIds } from "../ai/input";
import { eachInTurn, itemsById } from "../ai/items";
import { explained } from "../failure";

type Input = {
  /** The items' ids, as search-photos returns them, separated by commas. */
  ids: string;
  /** "true" to add them to Favorites (when left out), "false" to remove them. */
  favorite?: string;
};

/** The items to change, and those already as asked. */
async function plan(input: Input | undefined) {
  const ask = fields(input);
  const favorite = parseFlag(ask.favorite, "favorite", true);
  const items = await itemsById(parseIds(ask.ids));
  return {
    favorite,
    change: items.filter((asset) => asset.favorite !== favorite),
    keep: items.filter((asset) => asset.favorite === favorite),
  };
}

const where = (favorite: boolean) => (favorite ? "in Favorites" : "out of Favorites");

/** Asks before changing the heart of any item; nothing to ask when every item already is as asked. */
export const confirmation: Tool.Confirmation<Input> = (input) =>
  explained(async () => {
    const { favorite, change, keep } = await plan(input);
    if (change.length === 0) return undefined;
    const items = counted(change.length, "item");
    const unchanged = keep.length > 0 ? `${counted(keep.length, "item")} already ${where(favorite)}` : undefined;
    return {
      message: favorite ? `Add ${items} to Favorites?` : `Remove ${items} from Favorites?`,
      info: [
        { name: "Items", value: listItems(change) },
        { name: "Unchanged", value: unchanged },
      ],
    };
  });

/** Adds items to Favorites, or removes them, as the heart in Photos does. */
export default function tool(input: Input) {
  return explained(async () => {
    const { favorite, change, keep } = await plan(input);
    const changed = (n: number) =>
      `${favorite ? "Added" : "Removed"} ${counted(n, "item")} ${favorite ? "to" : "from"} Favorites`;
    await eachInTurn(change, (asset) => setFavorite(asset.id, favorite), changed);
    const result = { favorite, changed: change.map((asset) => asset.uuid), unchanged: keep.map((asset) => asset.uuid) };
    if (change.length === 0) {
      const which = keep.length === 1 ? "the item is" : "every item is";
      return { ...result, message: `Nothing to change: ${which} already ${where(favorite)}.` };
    }
    const already =
      keep.length > 0 ? `; ${counted(keep.length, "item")} already ${keep.length === 1 ? "was" : "were"}` : "";
    return { ...result, message: `${changed(change.length)}${already}.` };
  });
}
