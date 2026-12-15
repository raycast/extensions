import type { Tool } from "@raycast/api";

import { userAlbumsOrFail } from "../api/library";
import { albumName, counted } from "../api/model";
import { addToAlbum, addToNewAlbum } from "../api/photos-app";
import { listItems } from "../ai/confirm";
import { fields, given, parseIds } from "../ai/input";
import { eachInTurn, itemsById, sameName } from "../ai/items";
import { explained } from "../failure";

type Input = {
  /** The new album's name. */
  name: string;
  /** The ids of the items to put in it, as search-photos returns them, separated by commas: at least one. */
  ids: string;
};

/** The album's name and the items for it; no items when an album of that name exists, under its name. */
async function plan(input: Input | undefined) {
  const ask = fields(input);
  const name = albumName(given(ask.name) ?? "");
  const existing = (await userAlbumsOrFail()).find((album) => sameName(album.title, name));
  return existing ? { name: existing.title } : { name, items: await itemsById(parseIds(ask.ids)) };
}

const made = (name: string, n: number) => `Made the album "${name}" with ${counted(n, "item")}`;

/** Asks before making an album; nothing to ask when one of that name exists, as then nothing is made. */
export const confirmation: Tool.Confirmation<Input> = (input) =>
  explained(async () => {
    const { name, items } = await plan(input);
    if (!items) return undefined;
    return {
      message: `Make the album "${name}" with ${counted(items.length, "item")}?`,
      info: [
        { name: "Album", value: name },
        { name: "Items", value: listItems(items) },
      ],
    };
  });

/**
 * Makes an album with items in it, as Add to Album's New Album does. When an album of that name
 * exists it makes nothing and says so.
 */
export default function tool(input: Input) {
  return explained(async () => {
    const { name, items } = await plan(input);
    if (!items) {
      return {
        created: false,
        album: name,
        added: 0,
        message: `An album named "${name}" already exists, so none was made. To put the items in it, use add-to-album.`,
      };
    }
    const [first, ...rest] = items;
    const uuid = await addToNewAlbum(first.id, name);
    if (!uuid && rest.length > 0) {
      throw new Error(
        `Photos made the album "${name}" with ${first.filename} but didn't say which album it is: add the other ${counted(rest.length, "item")} with add-to-album.`,
      );
    }
    await eachInTurn(
      rest,
      (asset) => addToAlbum(asset.id, uuid),
      (done) => made(name, done),
      1,
    );
    return { created: true, album: name, added: items.length, message: `${made(name, items.length)}.` };
  });
}
