import { readFile, stat } from "node:fs/promises";
import { basename } from "node:path";
import { Effect } from "effect";
import type {
  TeakClient as Client,
  CreateCardInput,
  UpdateCardInput,
} from "teak-sdk";
import { TeakClient } from "teak-sdk/effect";
import { RaycastApiError } from "./apiErrors";
import {
  type CardsResponse,
  decodeCardsPage,
  decodeQuickSave,
  decodeRaycastCard,
  type FolderCardsResult,
  type FoldersResponse,
  folderCardsView,
  folderView,
  type QuickSaveResponse,
  type RaycastCard,
  type RaycastFolder,
  type RaycastTagOperation,
  type TagsResponse,
  tagOperationView,
} from "./apiSchemas";
import { HIDDEN_TAGS } from "./hiddenTags";
import type { RaycastCardType, RaycastSort } from "./searchFilters";
import { withRaycastErrors } from "./teak";

// The Teak calls Raycast makes, each an Effect on teak-sdk/effect's
// TeakClient that fails with a RaycastApiError. Run them with `runTeak`
// (actions, AI tools, no-view commands) or read them through atoms (views).

export {
  getRecoveryHint,
  getUserFacingErrorMessage,
  RaycastApiError,
  type RaycastApiErrorCode,
} from "./apiErrors";
export type {
  CardsResponse,
  FolderCardsResult,
  FoldersResponse,
  QuickSaveResponse,
  RaycastCard,
  RaycastCardLink,
  RaycastFolder,
  RaycastLinkPrice,
  RaycastTagOperation,
  TagSummary,
  TagsResponse,
} from "./apiSchemas";
export type { AuthMode } from "./oauth";
export { runTeak } from "./teak";

/**
 * The SDK's card list filters as Raycast's views set them: one type, the
 * sorts Raycast offers, and the detail fields it always asks for.
 */
export type CardSearchInput = Omit<
  NonNullable<Parameters<Client["cards"]["list"]>[0]>,
  "include" | "sort" | "type"
> & {
  sort?: RaycastSort;
  type?: RaycastCardType;
};

const CARD_DETAIL_INCLUDE = "content,metadata,processing";

export type { CreateCardInput, UpdateCardInput } from "teak-sdk";

/** One call on the client, with Raycast's errors. */
const teak = <A>(
  call: (
    client: TeakClient["Service"],
  ) => Effect.Effect<
    A,
    import("teak-sdk/effect").TeakApiError | RaycastApiError
  >,
) =>
  withRaycastErrors(
    Effect.gen(function* () {
      return yield* call(yield* TeakClient);
    }),
  );

const requireCardId = (cardId: string) => {
  const normalizedCardId = cardId.trim();
  return normalizedCardId
    ? Effect.succeed(normalizedCardId)
    : Effect.fail(new RaycastApiError("INVALID_INPUT"));
};

const onCard = <A>(
  cardId: string,
  call: (
    client: TeakClient["Service"],
    id: string,
  ) => Effect.Effect<
    A,
    import("teak-sdk/effect").TeakApiError | RaycastApiError
  >,
) =>
  Effect.flatMap(requireCardId(cardId), (id) =>
    teak((client) => call(client, id)),
  );

export const createCard = (
  input: CreateCardInput,
): Effect.Effect<QuickSaveResponse, RaycastApiError, TeakClient> =>
  teak((client) => Effect.flatMap(client.cards.create(input), decodeQuickSave));

export const quickSaveCard = (input: string | CreateCardInput) =>
  createCard(typeof input === "string" ? { content: input } : input);

export const searchCards = (
  input: CardSearchInput,
): Effect.Effect<CardsResponse, RaycastApiError, TeakClient> =>
  teak((client) =>
    Effect.flatMap(
      client.cards.list({ ...input, include: CARD_DETAIL_INCLUDE }),
      decodeCardsPage,
    ),
  );

export const hasHiddenCards: Effect.Effect<
  boolean,
  RaycastApiError,
  TeakClient
> = Effect.map(
  Effect.forEach(HIDDEN_TAGS, (tag) => searchCards({ limit: 1, tag }), {
    concurrency: "unbounded",
  }),
  (pages) => pages.some((page) => page.items.length > 0),
);

export const getFavoriteCards = (input: CardSearchInput) =>
  searchCards({ ...input, favorited: true });

const asCard = Effect.flatMap(decodeRaycastCard);

export const getCardById = (
  cardId: string,
): Effect.Effect<RaycastCard, RaycastApiError, TeakClient> =>
  onCard(cardId, (client, id) => asCard(client.cards.get(id)));

export const updateCard = (cardId: string, input: UpdateCardInput) =>
  onCard(cardId, (client, id) => asCard(client.cards.update(id, input)));

export const setCardFavorite = (cardId: string, isFavorited: boolean) =>
  onCard(cardId, (client, id) =>
    asCard(client.cards.setFavorite(id, isFavorited)),
  );

export const setCardArchived = (cardId: string, isArchived: boolean) =>
  onCard(cardId, (client, id) =>
    asCard(client.cards.setArchived(id, isArchived)),
  );

export const setCardDone = (cardId: string, done: boolean) =>
  onCard(cardId, (client, id) => asCard(client.cards.setDone(id, done)));

export const refreshCard = (cardId: string) =>
  Effect.asVoid(onCard(cardId, (client, id) => client.cards.refresh(id)));

export const softDeleteCard = (cardId: string) =>
  Effect.asVoid(onCard(cardId, (client, id) => client.cards.delete(id)));

export const restoreCard = (cardId: string) =>
  Effect.asVoid(onCard(cardId, (client, id) => client.cards.restore(id)));

export const permanentlyDeleteCard = (cardId: string) =>
  Effect.asVoid(
    onCard(cardId, (client, id) =>
      client.cards.delete(id, { permanent: true }),
    ),
  );

const MIME_BY_EXTENSION: Record<string, string> = {
  avif: "image/avif",
  gif: "image/gif",
  heic: "image/heic",
  jpeg: "image/jpeg",
  jpg: "image/jpeg",
  m4a: "audio/mp4",
  md: "text/markdown",
  mov: "video/quicktime",
  mp3: "audio/mpeg",
  mp4: "video/mp4",
  pdf: "application/pdf",
  png: "image/png",
  svg: "image/svg+xml",
  txt: "text/plain",
  wav: "audio/wav",
  webm: "video/webm",
  webp: "image/webp",
  zip: "application/zip",
};

export const mimeTypeForFile = (filePath: string): string => {
  const extension = filePath.split(".").pop()?.toLowerCase() ?? "";
  return MIME_BY_EXTENSION[extension] ?? "application/octet-stream";
};

export const MAX_UPLOAD_BYTES = 100 * 1024 * 1024;

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

const requireWebUrl = (url: string) => {
  const parsed = URL.canParse(url) ? new URL(url) : null;
  return parsed &&
    (parsed.protocol === "https:" ||
      (parsed.protocol === "http:" && LOOPBACK_HOSTS.has(parsed.hostname)))
    ? Effect.succeed(parsed.href)
    : Effect.fail(new RaycastApiError("REQUEST_FAILED"));
};

const fileSizeOf = (filePath: string) =>
  Effect.tryPromise({
    try: () => stat(filePath),
    catch: () => new RaycastApiError("FILE_UNREADABLE"),
  });

const fileBytes = (filePath: string) =>
  Effect.tryPromise({
    try: () => readFile(filePath),
    catch: () => new RaycastApiError("FILE_UNREADABLE"),
  });

export const saveFileCard = Effect.fn("saveFileCard")(function* (
  filePath: string,
  input: { source: string; tags?: string[] },
) {
  const fileName = basename(filePath);
  const { size: fileSize } = yield* fileSizeOf(filePath);
  if (fileSize > MAX_UPLOAD_BYTES) {
    return yield* Effect.fail(new RaycastApiError("INVALID_INPUT"));
  }
  const mimeType = mimeTypeForFile(filePath);
  return yield* teak((client) =>
    Effect.gen(function* () {
      const upload = yield* client.uploads.create({
        fileName,
        fileSize,
        mimeType,
      });
      const { fileEtag } = yield* client.uploads.putFile(
        yield* requireWebUrl(upload.uploadUrl),
        new Uint8Array(yield* fileBytes(filePath)),
        mimeType,
      );
      return yield* decodeQuickSave(
        yield* client.cards.create({
          fileEtag,
          fileKey: upload.fileKey,
          fileName,
          fileSize,
          mimeType,
          source: input.source,
          tags: input.tags,
        }),
      );
    }),
  );
});

export const listTags: Effect.Effect<
  TagsResponse,
  RaycastApiError,
  TeakClient
> = teak((client) =>
  Effect.map(client.tags.list(), (tags) => ({ items: tags.items })),
);

export const startTagOperation = (
  operation:
    | { kind: "delete"; tag: string }
    | { kind: "merge"; into: string; tag: string }
    | { kind: "rename"; tag: string; to: string },
): Effect.Effect<RaycastTagOperation, RaycastApiError, TeakClient> =>
  teak((client) => {
    switch (operation.kind) {
      case "delete":
        return Effect.map(client.tags.delete(operation.tag), tagOperationView);
      case "merge":
        return Effect.map(
          client.tags.merge(operation.tag, operation.into),
          tagOperationView,
        );
      default:
        return Effect.map(
          client.tags.rename(operation.tag, operation.to),
          tagOperationView,
        );
    }
  });

export const getTagOperation = (operationId: string) =>
  teak((client) =>
    Effect.map(client.tags.operation(operationId), tagOperationView),
  );

export const listFolders: Effect.Effect<
  FoldersResponse,
  RaycastApiError,
  TeakClient
> = teak((client) =>
  Effect.map(client.folders.list(), (folders) => ({
    items: folders.items.map(folderView),
  })),
);

export const createSmartFolder = (input: {
  name: string;
  query: string;
}): Effect.Effect<RaycastFolder, RaycastApiError, TeakClient> =>
  teak((client) =>
    Effect.map(client.folders.create({ ...input, kind: "smart" }), folderView),
  ).pipe(
    Effect.mapError((error) =>
      error.code === "CONFLICT"
        ? new RaycastApiError("FOLDER_EXISTS", 409)
        : error,
    ),
  );

export const addCardToFolder = (
  folderId: string,
  cardId: string,
): Effect.Effect<FolderCardsResult, RaycastApiError, TeakClient> =>
  Effect.flatMap(requireCardId(cardId), (id) =>
    teak((client) =>
      Effect.map(client.folders.addCards(folderId, [id]), folderCardsView),
    ),
  );
