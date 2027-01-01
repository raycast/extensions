import {
  Data,
  Effect,
  Option,
  Schema,
  SchemaTransformation,
  Struct,
} from "effect";
import type {
  Card,
  CardLinkRef,
  CardListItem,
  CardsPage,
  CreateCardResponse,
  Folder,
  FolderCardsResult,
  TagOperation,
  TagSummary,
} from "teak-sdk";
import { Card as CardSchema } from "teak-sdk/schema";
import { RaycastApiError } from "./apiErrors";

// Raycast reads the API's answers with the API's own Schemas (teak-sdk's
// `Card`), keeping only what the views need: the fields every view reads
// must decode or the request fails; a newer field that doesn't decode is
// left out, as it is from a server that predates it.

export type { FolderCardsResult, TagSummary } from "teak-sdk";

export type RaycastCardLink = CardLinkRef;
export type RaycastLinkPrice = NonNullable<Card["linkPrice"]>;

const VIEW_FIELDS = [
  "aiSummary",
  "aiTags",
  "content",
  "createdAt",
  "fileUrl",
  "id",
  "isFavorited",
  "linkPreviewImageUrl",
  "metadataDescription",
  "metadataTitle",
  "notes",
  "screenshotUrl",
  "tags",
  "thumbnailUrl",
  "type",
  "updatedAt",
  "url",
] as const satisfies readonly (keyof Card)[];

const NEWER_FIELDS = [
  "aiTranscript",
  "archivedAt",
  "backlinks",
  "colors",
  "completedAt",
  "fileName",
  "fileSize",
  "folderIds",
  "isArchived",
  "isDeleted",
  "isHidden",
  "linkAuthor",
  "linkCategory",
  "linkFacts",
  "linkPrice",
  "linkPublishedAt",
  "linkPublisher",
  "linkSiteName",
  "links",
  "mimeType",
  "savedAt",
  "sourceTitle",
  "sourceUrl",
] as const satisfies readonly (keyof Card)[];

type ViewField = (typeof VIEW_FIELDS)[number];
type NewerField = (typeof NEWER_FIELDS)[number];

export type RaycastCard = Pick<Card, ViewField> &
  Partial<Pick<Card, NewerField>> & { appUrl: string | null; title: string };

type FieldSchema = Schema.Codec<unknown, unknown>;
const fieldSchema = (field: keyof Card): FieldSchema => {
  const schema = CardSchema.fields[field as keyof typeof CardSchema.fields];
  return ("schema" in schema ? schema.schema : schema) as FieldSchema;
};

const ViewCard = Schema.Struct({
  ...Object.fromEntries(
    VIEW_FIELDS.map((field) => [field, fieldSchema(field)]),
  ),
  appUrl: Schema.NullOr(Schema.String),
} as Record<string, FieldSchema>);

const ENTRY_LISTS: ReadonlySet<NewerField> = new Set([
  "backlinks",
  "colors",
  "linkFacts",
  "links",
]);

const readableEntries = (list: FieldSchema) => {
  const entry = Schema.decodeUnknownOption(
    (list as unknown as { value: FieldSchema }).value,
  );
  return (value: unknown): Option.Option<unknown> =>
    Array.isArray(value)
      ? Option.some(
          value
            .map((item) => entry(item))
            .filter(Option.isSome)
            .map((e) => e.value),
        )
      : Option.none();
};

const newerDecoders = Object.fromEntries(
  NEWER_FIELDS.map((field) => [
    field,
    ENTRY_LISTS.has(field)
      ? readableEntries(fieldSchema(field))
      : Schema.decodeUnknownOption(fieldSchema(field)),
  ]),
) as Record<NewerField, (value: unknown) => Option.Option<unknown>>;

/** The card's title, or one like it from a server that sends none. */
const titleOf = (card: Record<string, unknown>): string => {
  const { content, fileName, metadataTitle, title, type, url } = card;
  const site =
    type === "link" && typeof url === "string" && URL.canParse(url)
      ? new URL(url).hostname.replace(/^www\./, "")
      : null;
  const firstLine =
    typeof content === "string"
      ? content
          .trim()
          .split(/\r?\n/, 1)[0]
          .replace(/^[#>*\s]+/, "")
      : null;
  return (
    [title, metadataTitle, fileName, site, firstLine].find(
      (value): value is string =>
        typeof value === "string" && value.trim() !== "",
    ) ?? (type === "palette" ? "Color palette" : "Saved card")
  );
};

const decodeView = Schema.decodeUnknownOption(ViewCard);

export const decodeRaycastCard = (
  card: CardListItem | Card | unknown,
): Effect.Effect<RaycastCard, RaycastApiError> => {
  const view = decodeView(card);
  if (Option.isNone(view)) {
    return Effect.fail(new RaycastApiError("REQUEST_FAILED"));
  }
  const source = card as Record<string, unknown>;
  const newer: Partial<Record<NewerField, unknown>> = {};
  for (const field of NEWER_FIELDS) {
    newer[field] = Option.getOrUndefined(newerDecoders[field](source[field]));
  }
  return Effect.succeed({
    ...(card as Card),
    ...(view.value as object),
    ...newer,
    title: titleOf(source),
  } as RaycastCard);
};

export interface TagsResponse {
  items: TagSummary[];
}

export type SimilarityStatus = NonNullable<CardsPage["similarity"]>;

export interface CardsResponse {
  didYouMean?: string;
  items: RaycastCard[];
  nextCursor: string | null;
  similarity?: SimilarityStatus;
  total: number;
}

export type RaycastFolder = Pick<
  Folder,
  "cardCount" | "color" | "id" | "kind" | "name" | "query"
>;

export interface FoldersResponse {
  items: RaycastFolder[];
}

export type RaycastTagOperation = Pick<
  TagOperation,
  "changed" | "error" | "id" | "kind" | "status" | "total"
>;

export type QuickSaveResponse = Omit<CreateCardResponse, "appUrl" | "card"> & {
  appUrl: string | null;
  card: RaycastCard | null;
};

const SIMILARITY_STATUSES: readonly string[] = ["ok", "pending", "unavailable"];

export const decodeCardsPage = (
  page: CardsPage,
): Effect.Effect<CardsResponse, RaycastApiError> =>
  Effect.map(Effect.forEach(page.items, decodeRaycastCard), (items) => ({
    didYouMean: page.didYouMean,
    items,
    nextCursor: page.pageInfo.nextCursor,
    similarity:
      page.similarity && SIMILARITY_STATUSES.includes(page.similarity)
        ? page.similarity
        : undefined,
    total: page.items.length,
  }));

export const folderView = (folder: Folder): RaycastFolder =>
  Struct.pick(folder, ["cardCount", "color", "id", "kind", "name", "query"]);

export const folderCardsView = (result: FolderCardsResult): FolderCardsResult =>
  Struct.pick(result, ["failedIds", "folderLimitIds", "updatedIds"]);

export const tagOperationView = (
  operation: TagOperation,
): RaycastTagOperation =>
  Struct.pick(operation, ["changed", "error", "id", "kind", "status", "total"]);

export const decodeQuickSave = (
  response: CreateCardResponse,
): Effect.Effect<QuickSaveResponse, RaycastApiError> =>
  Effect.map(
    response.card
      ? Effect.map(decodeRaycastCard(response.card), Option.some)
      : Effect.succeed(Option.none<RaycastCard>()),
    (card) => ({
      appUrl: response.appUrl,
      card: Option.getOrNull(card),
      cardId: response.cardId,
      status: response.status,
      ...(response.resaved === true ? { resaved: true as const } : {}),
      ...(response.resaved === true && response.wasArchived === true
        ? { wasArchived: true as const }
        : {}),
    }),
  );

export const RequiredText = (message: string) =>
  Schema.String.annotate({ message })
    .pipe(
      Schema.decodeTo(
        Schema.Trimmed.check(Schema.isMinLength(1)).annotate({ message }),
        SchemaTransformation.trim(),
      ),
    )
    .annotateKey({ messageMissingKey: message });

export const ToolCardId = RequiredText("cardId is required");

export class ToolInputError extends Data.TaggedError("ToolInputError")<{
  readonly message: string;
}> {}

export const decodeToolInput =
  <S extends Schema.Decoder<unknown>>(schema: S) =>
  (input: unknown): Effect.Effect<S["Type"], ToolInputError> =>
    Schema.decodeUnknownEffect(schema)(input).pipe(
      Effect.mapError(
        (error) =>
          new ToolInputError({
            message: error.message.split("\n")[0] ?? "Invalid input",
          }),
      ),
    );
