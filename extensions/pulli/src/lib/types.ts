// The v1 replies as the extension reads them. Every shape comes from
// `generated/v1.generated.ts` (`just core generate-types`). What is local is
// how a list is read: one row at a time, because the generated enums are
// closed and a value from a newer Pulli would otherwise reject the whole list.

import { type } from "arktype";
import {
	CollectionItemDetailSchema,
	CollectionItemSchema,
	FetchDetailSchema,
	FetchIdSchema,
	FetchSchema,
	PackFileSchema,
	type PackFile,
} from "./generated/v1.generated";

export type { PackFile };

/// A fetch read with `?detail=full`.
export const DetailedFetchSchema = FetchSchema.and({ detail: FetchDetailSchema });
export type DetailedFetch = typeof DetailedFetchSchema.infer;

/// A collection item read with `?detail=full`.
export const DetailedCollectionItemSchema = CollectionItemSchema.and({ detail: CollectionItemDetailSchema });
export type DetailedCollectionItem = typeof DetailedCollectionItemSchema.infer;

/// What the extension reads of a fetch it has just added.
export const AddedFetchSchema = type({ id: FetchIdSchema, filename: "string" });
export type AddedFetch = typeof AddedFetchSchema.infer;

/// Reasons already logged. A list is polled every few seconds, and a row this
/// build can't read stays unreadable until the extension updates.
const loggedUnreadable = new Set<string>();

/// Reads one row of a list, or logs once why it can't and answers null.
function rowReader<Row>(schema: (raw: unknown) => Row | type.errors, what: string): (raw: unknown) => Row | null {
	return (raw) => {
		const row = schema(raw);
		if (!(row instanceof type.errors)) return row;
		const reason = `${what}: ${row.summary}`;
		if (!loggedUnreadable.has(reason)) {
			loggedUnreadable.add(reason);
			console.warn(`[Pulli] Left out a <${what}> this build can't read: <${row.summary}>`);
		}
		return null;
	};
}

/// The rows a reader accepted, and how many it left out.
function readableRows<Row>(items: unknown[], readRow: (raw: unknown) => Row | null) {
	const rows = items.map(readRow);
	const readable = rows.filter((row) => row != null);
	return { readable, unreadable: rows.length - readable.length };
}

const readFetchRow = rowReader(DetailedFetchSchema, "fetch");
const readPackFile = rowReader(PackFileSchema, "torrent file");
const readCollectionItem = rowReader(DetailedCollectionItemSchema, "collection item");

export const FetchListSchema = type({ fetches: "unknown[]" }).pipe(({ fetches }) => {
	const { readable, unreadable } = readableRows(fetches, readFetchRow);
	return { items: readable, unreadable };
});
export type FetchList = typeof FetchListSchema.infer;

const TorrentPackFilesSchema = type({ kind: "'torrent_pack'", files: "unknown[]" }).pipe(({ kind, files }) => {
	const { readable, unreadable } = readableRows(files, readPackFile);
	return { kind, files: readable, unreadable };
});
export type TorrentPackFileList = typeof TorrentPackFilesSchema.infer;

/// The items are in ordinal order: the ordinal is the item's key, and a gap in
/// it is normal.
const CollectionItemsSchema = type({ kind: "'collection'", items: "unknown[]" }).pipe(({ kind, items }) => {
	const { readable, unreadable } = readableRows(items, readCollectionItem);
	return { kind, items: readable, unreadable };
});
export type CollectionItemList = typeof CollectionItemsSchema.infer;

/// A torrent pack's files or a collection's items, one shape per fetch.
export const ContentsListSchema = TorrentPackFilesSchema.or(CollectionItemsSchema);
export type ContentsList = typeof ContentsListSchema.infer;
