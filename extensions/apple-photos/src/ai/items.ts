import { countAssets, findAssets, placeNames } from "../api/library";
import {
  type Asset,
  type AssetKind,
  type Choice,
  assetKind,
  counted,
  filterValue,
  localIso,
  sortChoices,
} from "../api/model";
import { toolError } from "../failure";
import { parseId } from "./input";

/** An item as the tools give it to Ray. */
export type ToolItem = {
  /** What the other tools take to act on the item. */
  id: string;
  /** When it was taken, in local time. */
  date: string;
  kind: Lowercase<AssetKind>;
  filename: string;
  favorite: boolean;
  /** Where it was taken: the place Photos names, when it names one. */
  place?: string;
};

/** One item as the tools give it, with the place Photos names for it when it has one. */
export function toolItem(asset: Asset, place?: string): ToolItem {
  return {
    id: asset.uuid,
    date: localIso(asset.date),
    kind: assetKind(asset).toLowerCase() as Lowercase<AssetKind>,
    filename: asset.filename,
    favorite: asset.favorite,
    place,
  };
}

/** The most characters of a text the user wrote (a title, a caption) that reach Ray. */
const MAX_TEXT = 500;

/** `text`, cut to `MAX_TEXT` characters with an ellipsis when longer. */
export function clipped(text: string | undefined): string | undefined {
  const characters = Array.from(text ?? "");
  if (characters.length <= MAX_TEXT) return text;
  const kept = characters.slice(0, MAX_TEXT - 1).join("");
  return `${kept.trimEnd()}…`;
}

/** The items as the tools give them, each with the place Photos names for it. */
export async function toolItems(assets: Asset[]): Promise<ToolItem[]> {
  const places = await placeNames(assets.filter((asset) => asset.location).map((asset) => asset.uuid));
  return assets.map((asset) => toolItem(asset, places.get(asset.uuid)));
}

/** The items the UUIDs name, in their order; fails on the first the library doesn't show. */
export async function itemsById(uuids: string[]): Promise<Asset[]> {
  const found = new Map((await findAssets({ uuids, limit: uuids.length })).map((asset) => [asset.uuid, asset]));
  return uuids.map((uuid) => {
    const asset = found.get(uuid);
    if (!asset) {
      throw new Error(
        `Photos shows no item ${uuid}: it was deleted or hidden, or the id isn't one search-photos returned. Search again.`,
      );
    }
    return asset;
  });
}

/** The one item a tool is given. */
export const itemById = async (id: unknown) => (await itemsById([parseId(id)]))[0];

/** Whether two names are the same to a person: case and spacing aside, accents kept. */
export const sameName = (a: string, b: string) =>
  a.trim().localeCompare(b.trim(), undefined, { sensitivity: "accent" }) === 0;

/** Names listed in an error, at most. */
const LISTED_NAMES = 30;

/** An album, or a person with the full name Photos keeps besides the name it shows. */
type Named = Choice & { fullName?: string };

/** The names a choice answers to, each once: the one Photos shows, and a person's full name. */
const namesOf = (choice: Named) => [...new Set([choice.title, choice.fullName ?? ""])].filter(Boolean);

/** `album:12`, `person:3`: how a tool names one of several albums or people of the same name. */
const ID_FORM = /^(album|person):\s*([0-9]+)$/i;

/**
 * The album or person `name` names: by its name as Photos shows it, a person by the full name too,
 * or by the id an earlier error gave (`album:12`). Else an error Ray can act on: same-named ones
 * listed with their ids and how many items each holds, or the names close to it, or all of them.
 */
export async function named<T extends Named>(choices: T[], name: string, kind: "album" | "person", hint = "") {
  const plural = kind === "album" ? "albums" : "people";
  const id = ID_FORM.exec(name.trim());
  if (id) {
    const choice = id[1].toLowerCase() === kind ? choices.find((choice) => choice.id === Number(id[2])) : undefined;
    if (choice) return choice;
    throw new Error(`No ${kind} has the id "${name}" in Photos: pass the ${kind}'s name, or an id an error listed.`);
  }
  const matches = choices.filter((choice) => namesOf(choice).some((title) => sameName(title, name)));
  if (matches.length === 1) return matches[0];
  if (matches.length > 1) {
    const counts = await Promise.all(matches.map((choice) => countAssets({ filter: { type: kind, id: choice.id } })));
    const listed = matches.map((choice, index) => {
      const names = namesOf(choice).map((title) => `"${title}"`);
      return `${filterValue({ type: kind, id: choice.id })} (${names.join(", ")}, ${counted(counts[index], "item")})`;
    });
    throw new Error(
      `${matches.length} ${plural} are named "${name}" in Photos: ${listed.join("; ")}. Pass one of these ids in "${kind}", or ask the user which one.`,
    );
  }
  if (choices.length === 0) throw new Error(`The user has no ${plural} in Photos.${hint}`);
  const wanted = name.trim().toLowerCase();
  const near = choices.filter((choice) =>
    namesOf(choice).some((title) => title.toLowerCase().includes(wanted) || wanted.includes(title.toLowerCase())),
  );
  const listed = [...new Set(sortChoices(near.length > 0 ? near : choices).map((choice) => `"${choice.title}"`))];
  const more = listed.length > LISTED_NAMES ? `, and ${listed.length - LISTED_NAMES} more` : "";
  const names = `${listed.slice(0, LISTED_NAMES).join(", ")}${more}`;
  throw new Error(
    `No ${kind} is named "${name}" in Photos. ${near.length > 0 ? "Close names" : `The user's ${plural}`}: ${names}.${hint}`,
  );
}

/**
 * Runs `work` on each item in turn, as the commands do on one; a failure once something is done
 * (`before` items, done by the caller, then those of `assets`) says how many, as `done(count)` puts it.
 */
export async function eachInTurn(
  assets: Asset[],
  work: (asset: Asset) => Promise<unknown>,
  done: (n: number) => string,
  before = 0,
) {
  for (const [index, asset] of assets.entries()) {
    try {
      await work(asset);
    } catch (error) {
      if (before + index === 0) throw error;
      throw new Error(`${done(before + index)}, then Photos failed on ${asset.filename}: ${toolError(error).message}`);
    }
  }
}
