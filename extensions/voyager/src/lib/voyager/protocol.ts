export const PROTOCOL_VERSION = 2;
export const MAX_RESPONSE_BYTES = 1024 * 1024;

export type RequestType =
  "hello" | "work_catalog.list" | "work_item.open" | "folder.list" | "location.list" | "collection.list_entries";

export type ResponseStatus = "ok" | "empty" | "unavailable" | "rejected" | "error";

export type ErrorInfo = { code: string; retryable: boolean };

export type Envelope = {
  protocolVersion: number;
  requestId: string;
  instanceId: string;
  status: ResponseStatus;
  error?: ErrorInfo;
  /** All response fields except the common envelope. Per-request parsers interpret them. */
  body: Record<string, unknown>;
};

export type DecodeResult = { ok: true; envelope: Envelope } | { ok: false };

export type RequestParams = Record<string, string | number | boolean | undefined>;

const STATUSES: readonly string[] = ["ok", "empty", "unavailable", "rejected", "error"];

/** Encodes one request as a single UTF-8 JSON line terminated by LF. */
export function encodeRequest(type: RequestType, requestId: string, params: RequestParams = {}): string {
  const defined: RequestParams = {};
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) defined[key] = value;
  }
  return JSON.stringify({ ...defined, protocol_version: PROTOCOL_VERSION, request_id: requestId, type }) + "\n";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function decodeError(value: unknown): ErrorInfo | undefined {
  if (!isRecord(value) || typeof value.code !== "string") return undefined;
  return { code: value.code, retryable: value.retryable === true };
}

/** Decodes one response line (without the LF). Returns a failure when common fields do not match. */
export function decodeResponse(line: string): DecodeResult {
  let raw: unknown;
  try {
    raw = JSON.parse(line);
  } catch {
    return { ok: false };
  }
  if (!isRecord(raw)) return { ok: false };
  const { protocol_version, request_id, instance_id, status, error, ...body } = raw;
  if (typeof protocol_version !== "number" || typeof request_id !== "string" || typeof status !== "string") {
    return { ok: false };
  }
  if (!STATUSES.includes(status)) return { ok: false };
  return {
    ok: true,
    envelope: {
      protocolVersion: protocol_version,
      requestId: request_id,
      instanceId: typeof instance_id === "string" ? instance_id : "",
      status: status as ResponseStatus,
      error: decodeError(error),
      body,
    },
  };
}

// ---- Per-request ok response models ----

export type HelloInfo = { appVersion: string; protocolVersion: number; requests: string[] };

export type CatalogKind = "folder" | "collection" | "home" | "chat";

export type CatalogItem = {
  targetToken: string;
  title: string;
  kind: CatalogKind;
  locationName?: string;
  group?: { id: string; title: string };
  /** Present only when the app includes the pinned folder path. Collections are addressed by their token. */
  path?: string;
};

export type EntryKind = "folder" | "file" | "package";

export type EntryTag = { name: string; colorCode: number };

export type FolderEntry = {
  name: string;
  path: string;
  kind: EntryKind;
  size?: number;
  modifiedAt?: string | number;
  isHidden: boolean;
  tags?: EntryTag[];
};

export type FolderPage = { items: FolderEntry[]; cursor?: string };

export type LocationKind = "home" | "folder" | "volume";

export type VoyagerLocation = { name: string; path: string; kind: LocationKind; icon?: string };

export type OpenResult = "opened" | "target_missing" | "open_failed";

function str(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

function list(value: unknown): unknown[] | undefined {
  return Array.isArray(value) ? value : undefined;
}

/** Returns undefined for the whole response when any single item cannot be parsed. */
function mapAll<T>(value: unknown, map: (item: Record<string, unknown>) => T | undefined): T[] | undefined {
  const items = list(value);
  if (!items) return undefined;
  const result: T[] = [];
  for (const item of items) {
    const mapped = isRecord(item) ? map(item) : undefined;
    if (mapped === undefined) return undefined;
    result.push(mapped);
  }
  return result;
}

export function parseHello(envelope: Envelope): HelloInfo | undefined {
  // protocol_version is a common envelope field, so it never appears in the body.
  const requests = list(envelope.body.requests);
  if (!requests) return undefined;
  const names = requests.filter((entry): entry is string => typeof entry === "string");
  if (names.length !== requests.length) return undefined;
  return {
    appVersion: str(envelope.body.app_version) ?? "",
    protocolVersion: envelope.protocolVersion,
    requests: names,
  };
}

const CATALOG_KINDS: readonly string[] = ["folder", "collection", "home", "chat"];

export function parseCatalog(body: Record<string, unknown>): CatalogItem[] | undefined {
  return mapAll(body.items, (item): CatalogItem | undefined => {
    const targetToken = str(item.target_token);
    const title = str(item.title);
    const kind = str(item.kind);
    if (targetToken === undefined || title === undefined || kind === undefined || !CATALOG_KINDS.includes(kind)) {
      return undefined;
    }
    const group = isRecord(item.group) && typeof item.group.id === "string" ? item.group : undefined;
    return {
      targetToken,
      title,
      kind: kind as CatalogKind,
      locationName: str(item.location_name),
      group: group ? { id: group.id as string, title: str(group.title) ?? "" } : undefined,
      path: kind === "folder" ? str(item.path) : undefined,
    };
  });
}

const ENTRY_KINDS: readonly string[] = ["folder", "file", "package"];

export function parseFolderPage(body: Record<string, unknown>): FolderPage | undefined {
  const items = mapAll(body.items, (item): FolderEntry | undefined => {
    const name = str(item.name);
    const path = str(item.path);
    const kind = str(item.kind);
    if (name === undefined || path === undefined || kind === undefined || !ENTRY_KINDS.includes(kind)) {
      return undefined;
    }
    const modified = item.modified_at;
    const tags = Array.isArray(item.tags)
      ? item.tags
          .filter((tag): tag is Record<string, unknown> => typeof tag === "object" && tag !== null)
          .map((tag) => ({
            name: str(tag.name) ?? "",
            colorCode: typeof tag.color_code === "number" ? tag.color_code : 0,
          }))
          .filter((tag) => tag.name !== "")
      : undefined;
    return {
      name,
      path,
      kind: kind as EntryKind,
      size: typeof item.size === "number" ? item.size : undefined,
      modifiedAt: typeof modified === "string" || typeof modified === "number" ? modified : undefined,
      isHidden: item.is_hidden === true,
      tags: tags && tags.length > 0 ? tags : undefined,
    };
  });
  if (!items) return undefined;
  const cursor = str(body.cursor);
  return { items, cursor: cursor === "" ? undefined : cursor };
}

const LOCATION_KINDS: readonly string[] = ["home", "folder", "volume"];

export function parseLocations(body: Record<string, unknown>): VoyagerLocation[] | undefined {
  return mapAll(body.items, (item): VoyagerLocation | undefined => {
    const name = str(item.name);
    const path = str(item.path);
    const kind = str(item.kind);
    if (name === undefined || path === undefined || kind === undefined || !LOCATION_KINDS.includes(kind)) {
      return undefined;
    }
    const icon = str(item.icon_png);
    return {
      name,
      path,
      kind: kind as LocationKind,
      ...(icon?.startsWith("iVBORw0KGgo") ? { icon: `data:image/png;base64,${icon}` } : {}),
    };
  });
}

export function parseOpenResult(body: Record<string, unknown>): OpenResult | undefined {
  const result = str(body.result);
  return result === "opened" || result === "target_missing" || result === "open_failed" ? result : undefined;
}
