// What the extension asks Pulli to do, one function per v1 call.

import { randomUUID } from "node:crypto";
import {
	InfoSchema,
	SchedulerSchema,
	type CreateFetch,
	type RemovedFiles,
	type Scheduler,
	type SchedulerMode,
	type SchedulerOverride,
	type StartFetch,
	type UpdateSchedulerConfig,
} from "./generated/v1.generated";
import { PulliError } from "./pulli-error";
import { isTorrentPath } from "./source-kind";
import {
	AddedFetchSchema,
	ContentsListSchema,
	DetailedFetchSchema,
	FetchListSchema,
	type AddedFetch,
	type CollectionItemList,
	type ContentsList,
	type DetailedFetch,
	type FetchList,
	type TorrentPackFileList,
} from "./types";
import { ignoreReply, send } from "./v1";

const FETCHES = "/v1/fetches";

// ─── Capabilities ────────────────────────────────────────────────────

/// What the extension can't do against a Pulli that lacks each capability.
const CAPABILITY_PURPOSE = {
	fetch_detail: "show your fetches",
	fetch_files: "show a fetch's files",
	create_start: "add fetches without starting them",
	local_sources: "add .torrent files from this Mac",
	force_start: "start a fetch from scratch",
	remove_keep_files: "remove a fetch and keep its files",
	remove_trash_files: "move a fetch's file to the Trash",
	remove_collection_item: "remove an item from a collection",
	scheduler: "show the scheduler",
	scheduler_config: "change scheduler settings",
	scheduler_override: "force the scheduler",
} as const;

type Capability = keyof typeof CAPABILITY_PURPOSE;

/// Only the capabilities: a destination kind this build doesn't know must not
/// cost it the rest of `/v1/info`.
const CapabilitiesSchema = InfoSchema.pick("capabilities");

let knownCapabilities: Promise<string[]> | undefined;

async function readCapabilities(): Promise<string[]> {
	const { capabilities } = await send({ method: "GET", path: "/v1/info" }, CapabilitiesSchema);
	return capabilities;
}

export function forgetCapabilities(): void {
	knownCapabilities = undefined;
}

/// Asked once per command run. A failed read and a missing capability are both
/// asked again next time, so updating Pulli takes effect at once.
async function requireCapability(capability: Capability): Promise<void> {
	knownCapabilities ??= readCapabilities();
	const offered = await knownCapabilities.catch((error: unknown) => {
		forgetCapabilities();
		throw error;
	});
	if (offered.includes(capability)) return;
	forgetCapabilities();
	throw new PulliError("capability_unsupported", `Update Pulli to ${CAPABILITY_PURPOSE[capability]}.`);
}

// ─── Reads ───────────────────────────────────────────────────────────

export async function listFetches(): Promise<FetchList> {
	await requireCapability("fetch_detail");
	return send({ method: "GET", path: `${FETCHES}?detail=full` }, FetchListSchema);
}

export async function readFetch(id: string): Promise<DetailedFetch> {
	await requireCapability("fetch_detail");
	return send({ method: "GET", path: fetchPath(id, "?detail=full") }, DetailedFetchSchema);
}

/// What a torrent pack or a collection holds. A single fetch has no contents,
/// so Pulli's refusal comes back as the typed error, not an empty list.
export async function listContents(id: string): Promise<ContentsList> {
	await requireCapability("fetch_files");
	await requireCapability("fetch_detail");
	return send({ method: "GET", path: fetchPath(id, "/files?detail=full") }, ContentsListSchema);
}

/// A pack's files. A collection answers with items, so asking it for files is a
/// caller bug and throws.
export async function listTorrentPackFiles(id: string): Promise<TorrentPackFileList> {
	const contents = await listContents(id);
	if (contents.kind !== "torrent_pack") throw new Error(`fetch <${id}> has no torrent-pack files`);
	return contents;
}

/// A collection's items in ordinal order. A pack answers with files, so asking
/// it for items is a caller bug and throws.
export async function listCollectionItems(id: string): Promise<CollectionItemList> {
	const contents = await listContents(id);
	if (contents.kind !== "collection") throw new Error(`fetch <${id}> has no collection items`);
	return contents;
}

export async function schedulerStatus(): Promise<Scheduler> {
	await requireCapability("scheduler");
	return send({ method: "GET", path: "/v1/scheduler" }, SchedulerSchema);
}

// ─── Writes ──────────────────────────────────────────────────────────

/// Adds `source` without starting it. It isn't scheduled either, so it waits
/// until someone starts it.
export async function addFetch(source: string): Promise<AddedFetch> {
	await requireCapability("create_start");
	if (isTorrentPath(source)) await requireCapability("local_sources");
	const body: CreateFetch = { url: source, filename: null, start: false };
	return send({ method: "POST", path: FETCHES, body, headers: { "idempotency-key": randomUUID() } }, AddedFetchSchema);
}

/// `force` discards partial progress. Pulli answers a forced start of a running
/// fetch as done without restarting it.
export async function startFetch(id: string, { force = false }: { force?: boolean } = {}): Promise<void> {
	if (force) await requireCapability("force_start");
	const body: StartFetch | undefined = force ? { force } : undefined;
	await send({ method: "POST", path: fetchPath(id, "/start"), body }, ignoreReply);
}

export async function stopFetch(id: string): Promise<void> {
	await send({ method: "POST", path: fetchPath(id, "/stop") }, ignoreReply);
}

const REMOVAL_CAPABILITY = {
	keep: "remove_keep_files",
	trash: "remove_trash_files",
} as const satisfies Record<RemovedFiles, Capability>;

export async function removeFetch(id: string, files: RemovedFiles): Promise<void> {
	await requireCapability(REMOVAL_CAPABILITY[files]);
	await send({ method: "DELETE", path: fetchPath(id, `?files=${files}`) }, ignoreReply);
}

/// Removes one collection item by its ordinal. Its file stays on disk.
export async function removeCollectionItem(id: string, ordinal: number): Promise<void> {
	await requireCapability("remove_collection_item");
	await send({ method: "DELETE", path: fetchPath(id, `/files/${ordinal}`) }, ignoreReply);
}

export async function setSchedulerMode(mode: SchedulerMode): Promise<void> {
	await requireCapability("scheduler_override");
	const body: SchedulerOverride = { mode };
	await send({ method: "POST", path: "/v1/scheduler/override", body }, ignoreReply);
}

export async function updateSchedulerConfig(patch: UpdateSchedulerConfig): Promise<Scheduler> {
	await requireCapability("scheduler_config");
	return send({ method: "PATCH", path: "/v1/scheduler", body: patch }, SchedulerSchema);
}

/// Ids are opaque, so one must stay a single path segment. Encoding can't keep
/// an empty or dot segment from naming another route.
function fetchPath(id: string, tail: string): string {
	if (id === "" || id === "." || id === "..") {
		throw new PulliError("not_found", `No fetch has the id "${id}".`);
	}
	return `${FETCHES}/${encodeURIComponent(id)}${tail}`;
}
