import type { Tool } from "@raycast/api";

import { findAssets, userAlbumsOrFail } from "../api/library";
import { counted } from "../api/model";
import { addToAlbum } from "../api/photos-app";
import { listItems } from "../ai/confirm";
import { fields, given, parseIds } from "../ai/input";
import { eachInTurn, itemsById, named } from "../ai/items";
import { explained } from "../failure";

type Input = {
  /** The items' ids, as search-photos returns them, separated by commas. */
  ids: string;
  /** The name of one of the user's albums, as Photos shows it, or the id an error listed (album:12). */
  album: string;
};

/** The album, the items to add to it, and those it already holds. */
async function plan(input: Input | undefined) {
  const ask = fields(input);
  const uuids = parseIds(ask.ids);
  const name = given(ask.album);
  if (!name) throw new Error('No album given: pass the name of one of the user\'s albums in "album".');
  const found = userAlbumsOrFail().then((albums) =>
    named(albums, name, "album", " To make a new album, use create-album."),
  );
  const [album, items, holding] = await Promise.all([
    found,
    itemsById(uuids),
    found.then(({ id }) => findAssets({ filter: { type: "album", id }, uuids, limit: uuids.length })),
  ]);
  const held = new Set(holding.map((asset) => asset.uuid));
  return {
    album,
    add: items.filter((asset) => !held.has(asset.uuid)),
    already: items.filter((asset) => held.has(asset.uuid)),
  };
}

/** Asks before adding to an album; nothing to ask when the album already holds every item. */
export const confirmation: Tool.Confirmation<Input> = (input) =>
  explained(async () => {
    const { album, add, already } = await plan(input);
    if (add.length === 0) return undefined;
    return {
      message: `Add ${counted(add.length, "item")} to the album "${album.title}"?`,
      info: [
        { name: "Album", value: album.title },
        { name: "Items", value: listItems(add) },
        { name: "Already in It", value: already.length > 0 ? counted(already.length, "item") : undefined },
      ],
    };
  });

/** Adds items to one of the user's albums, as Add to Album does. */
export default function tool(input: Input) {
  return explained(async () => {
    const { album, add, already } = await plan(input);
    const added = (n: number) => `Added ${counted(n, "item")} to "${album.title}"`;
    await eachInTurn(add, (asset) => addToAlbum(asset.id, album.uuid), added);
    const result = {
      album: album.title,
      added: add.map((asset) => asset.uuid),
      alreadyIn: already.map((asset) => asset.uuid),
    };
    if (add.length === 0) {
      const which = already.length === 1 ? "the item" : "every item";
      return { ...result, message: `Nothing to add: "${album.title}" already holds ${which}.` };
    }
    const held = already.length > 0 ? `; it already held ${counted(already.length, "other")}` : "";
    return { ...result, message: `${added(add.length)}${held}.` };
  });
}
