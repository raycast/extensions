import type { Tool } from "@raycast/api";
import { Effect, Schema } from "effect";
import { parseTags } from "teak-sdk";
import {
  addCardToFolder,
  getCardById,
  listFolders,
  runTeak,
  setCardArchived,
  setCardDone,
  updateCard,
} from "../lib/api";
import { decodeToolInput, ToolCardId, ToolInputError } from "../lib/apiSchemas";
import { findManualFolder } from "../lib/folderLookup";
import {
  explainPaletteEdit,
  paletteHexes,
  parsePaletteHexList,
} from "../lib/paletteColors";

type Input = {
  /** The Teak card id to update. */
  cardId: string;
  /** Comma-separated tags to add to the card. */
  addTags?: string;
  /** Comma-separated tags to remove, including tags Teak added automatically. */
  removeTags?: string;
  /** Replacement notes. An empty string clears the notes. */
  notes?: string;
  /** Mark a link card done (true: read, watched, bought) or not done (false). Links only. */
  done?: boolean;
  /** Archive the card (true) or return it to the library (false). */
  archived?: boolean;
  /** Add the card to this manual folder: its name, or its id from list-folders. */
  addToFolder?: string;
  /** Palette cards only: comma-separated hex codes to add, such as "#FF5500, 2A9D8F". */
  addColors?: string;
  /** Palette cards only: comma-separated hex codes to remove. Removes apply before adds. */
  removeColors?: string;
};

const clean = (tags: string | undefined) => parseTags(tags) ?? [];

const InputSchema: Schema.Codec<Input, unknown> = Schema.Struct({
  cardId: ToolCardId,
  addTags: Schema.optionalKey(Schema.String),
  removeTags: Schema.optionalKey(Schema.String),
  notes: Schema.optionalKey(Schema.String),
  done: Schema.optionalKey(Schema.Boolean),
  archived: Schema.optionalKey(Schema.Boolean),
  addToFolder: Schema.optionalKey(Schema.String),
  addColors: Schema.optionalKey(Schema.String),
  removeColors: Schema.optionalKey(Schema.String),
});

const refuse = (message: string) =>
  Effect.fail(new ToolInputError({ message }));

const update = Effect.fn("tools.updateCard")(function* (raw: unknown) {
  const input = yield* decodeToolInput(InputSchema)(raw);
  const { cardId } = input;
  const addTags = clean(input.addTags).map((tag) => tag.toLowerCase());
  const removeTags = clean(input.removeTags).map((tag) => tag.toLowerCase());
  const isRemoved = (tag: string) => removeTags.includes(tag.toLowerCase());
  const changesTags = addTags.length > 0 || removeTags.length > 0;
  const changesTagsOrNotes = changesTags || input.notes !== undefined;
  const colorsToAdd = parsePaletteHexList(input.addColors);
  const colorsToRemove = parsePaletteHexList(input.removeColors);
  const changesColors =
    colorsToAdd.hexes.length + colorsToAdd.invalid.length > 0 ||
    colorsToRemove.hexes.length + colorsToRemove.invalid.length > 0;
  const changesAnything =
    changesTagsOrNotes ||
    changesColors ||
    input.done !== undefined ||
    input.archived !== undefined ||
    input.addToFolder?.trim();
  if (!changesAnything) {
    return yield* refuse(
      "Provide tags to add or remove, new notes, colors, done, archived, or a folder",
    );
  }

  let card = yield* getCardById(cardId);
  if (input.done !== undefined && card.type !== "link") {
    return yield* refuse("Only link cards can be marked done.");
  }
  if (changesColors) {
    if (card.type !== "palette") {
      return yield* refuse("Only palette cards have colors you can change.");
    }
    const problem = explainPaletteEdit(paletteHexes(card.colors), {
      add: colorsToAdd.hexes,
      invalid: [...colorsToRemove.invalid, ...colorsToAdd.invalid],
      remove: colorsToRemove.hexes,
    });
    if (problem) {
      return yield* refuse(problem);
    }
  }
  const folder = input.addToFolder?.trim()
    ? findManualFolder((yield* listFolders).items, input.addToFolder)
    : null;

  if (changesTagsOrNotes || changesColors) {
    const tags = Array.from(new Set([...card.tags, ...addTags])).filter(
      (tag) => !isRemoved(tag),
    );
    const removeAiTags = card.aiTags.filter(isRemoved);
    card = yield* updateCard(cardId, {
      ...(changesTags ? { tags } : {}),
      ...(removeAiTags.length > 0 ? { removeAiTags } : {}),
      ...(input.notes === undefined
        ? {}
        : { notes: input.notes.trim() ? input.notes.trim() : null }),
      ...(colorsToRemove.hexes.length > 0
        ? { removeColors: colorsToRemove.hexes }
        : {}),
      ...(colorsToAdd.hexes.length > 0 ? { addColors: colorsToAdd.hexes } : {}),
    });
  }
  if (input.done !== undefined) {
    card = yield* setCardDone(cardId, input.done);
  }
  if (input.archived !== undefined) {
    card = yield* setCardArchived(cardId, input.archived);
  }
  if (folder) {
    const result = yield* addCardToFolder(folder.id, cardId);
    if (result.updatedIds.length === 0 && result.failedIds.length > 0) {
      return yield* refuse(
        result.folderLimitIds.length > 0
          ? "That card is already in the most folders a card can be in."
          : "Teak couldn't add the card to the folder.",
      );
    }
  }

  return {
    aiTags: card.aiTags,
    appUrl: card.appUrl,
    cardId: card.id,
    ...(card.type === "palette" ? { colors: paletteHexes(card.colors) } : {}),
    isArchived: Boolean(card.isArchived),
    isDone: typeof card.completedAt === "number",
    ...(folder ? { addedToFolder: folder.name } : {}),
    notes: card.notes,
    tags: card.tags,
  };
});

export default function tool(input: Input) {
  return runTeak(update(input), "silent");
}

export const confirmation: Tool.Confirmation<Input> = (input) => {
  const info: { name: string; value: string }[] = [
    { name: "Card ID", value: input.cardId },
  ];
  if (clean(input.addTags).length) {
    info.push({ name: "Add Tags", value: clean(input.addTags).join(", ") });
  }
  if (clean(input.removeTags).length) {
    info.push({
      name: "Remove Tags",
      value: clean(input.removeTags).join(", "),
    });
  }
  if (input.notes !== undefined) {
    info.push({ name: "Notes", value: input.notes || "(clear)" });
  }
  for (const [name, value] of [
    ["Add Colors", input.addColors],
    ["Remove Colors", input.removeColors],
  ] as const) {
    const { hexes } = parsePaletteHexList(value);
    if (hexes.length > 0) {
      info.push({ name, value: hexes.join(", ") });
    }
  }
  if (input.done !== undefined) {
    info.push({
      name: "Done",
      value: input.done ? "Mark done" : "Mark not done",
    });
  }
  if (input.archived !== undefined) {
    info.push({
      name: "Archive",
      value: input.archived ? "Archive" : "Unarchive",
    });
  }
  if (input.addToFolder?.trim()) {
    info.push({ name: "Add to Folder", value: input.addToFolder.trim() });
  }
  // oxlint-disable-next-line teak/no-promise-code -- Raycast requires a Promise even for static tool confirmations.
  return Promise.resolve({ info, message: "Update this Teak card?" });
};
