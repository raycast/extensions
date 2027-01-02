import type { BrowserEntry, Profile } from "../types";
import { browserEntryId } from "./service-types";

type FileSource = "bookmark" | "history";
interface CacheStore {
  get(key: string): string | undefined;
  set(key: string, value: string): void;
  remove(key: string): void;
  clear(): void;
}

const previewKey = (source: FileSource, profile: Profile) =>
  `${profile.browserId ?? "chrome"}:${profile.id}:${source}`;
const maxBytes = 48 * 1024;

export class StartupPreviewCache {
  constructor(
    private store: CacheStore,
    private now = Date.now,
  ) {}

  read(
    source: FileSource,
    profile: Profile,
    limit: number,
  ): BrowserEntry[] | undefined {
    try {
      const raw = this.store.get(previewKey(source, profile));
      if (!raw) {
        // v2 未区分浏览器，不迁移旧结果。
        if ((profile.browserId ?? "chrome") === "chrome")
          this.store.remove(`${profile.id}:${source}`);
        return;
      }
      if (Buffer.byteLength(raw) > maxBytes) throw new Error("INVALID_PREVIEW");
      const value = JSON.parse(raw);
      const age = this.now() - value.savedAt;
      if (
        value.version !== 3 ||
        !Number.isFinite(value.savedAt) ||
        !Number.isFinite(age) ||
        age < 0 ||
        age > 5 * 60_000 ||
        !Array.isArray(value.entries) ||
        value.entries.length > 100
      )
        throw new Error("INVALID_PREVIEW");
      const entries = value.entries.map((row: unknown) =>
        restoreEntry(row, source, profile),
      );
      const ids = new Set<string>();
      for (const row of entries) {
        if (!row || ids.has(row.id)) throw new Error("INVALID_PREVIEW");
        ids.add(row.id);
      }
      return entries.slice(0, Math.min(100, limit));
    } catch {
      this.remove(source, profile);
      return;
    }
  }

  write(
    source: FileSource,
    profile: Profile,
    entries: BrowserEntry[],
    budget = maxBytes,
  ) {
    const browserId = profile.browserId ?? "chrome";
    try {
      const savedAt = this.now();
      let remaining =
        Math.min(maxBytes, budget) -
        Buffer.byteLength(JSON.stringify({ version: 3, savedAt, entries: [] }));
      const rows = [];
      for (const row of entries.slice(0, 100)) {
        if (remaining <= 0) break;
        if (
          row.source !== source ||
          row.incognito ||
          row.profile?.id !== profile.id ||
          (row.browserId ?? browserId) !== browserId ||
          (row.profile.browserId ?? browserId) !== browserId
        )
          continue;
        const { title, url, folder, visitedAt } = row;
        const data = {
          id: browserEntryId(browserId, row.id),
          title,
          url,
          folder,
          visitedAt,
        };
        const bytes =
          Buffer.byteLength(JSON.stringify(data)) + (rows.length ? 1 : 0);
        if (bytes > remaining) continue;
        rows.push(data);
        remaining -= bytes;
      }
      if (rows.length)
        this.store.set(
          previewKey(source, profile),
          JSON.stringify({ version: 3, savedAt, entries: rows }),
        );
      else this.remove(source, profile);
    } catch {
      this.remove(source, profile);
    }
  }

  remove(source: FileSource, profile: Profile) {
    try {
      this.store.remove(previewKey(source, profile));
    } catch {
      /* 缓存不可用时继续实时读取。 */
    }
  }

  clear() {
    try {
      this.store.clear();
      return true;
    } catch {
      return false;
    }
  }
}

function restoreEntry(
  value: unknown,
  source: FileSource,
  profile: Profile,
): BrowserEntry | undefined {
  if (!value || typeof value !== "object") return;
  const row = value as Partial<BrowserEntry>;
  if (
    row.incognito ||
    row.tabId !== undefined ||
    row.spaceId !== undefined ||
    row.profile !== undefined ||
    row.browserId !== undefined ||
    row.source !== undefined ||
    typeof row.id !== "string" ||
    !row.id.startsWith(
      browserEntryId(profile.browserId ?? "chrome", `${source}:${profile.id}:`),
    ) ||
    typeof row.title !== "string" ||
    typeof row.url !== "string"
  )
    return;
  if (
    source === "history" &&
    (typeof row.visitedAt !== "number" || !Number.isFinite(row.visitedAt))
  )
    return;
  return {
    id: row.id,
    ...(profile.browserId && { browserId: profile.browserId }),
    title: row.title,
    url: row.url,
    source,
    profile,
    folder: typeof row.folder === "string" ? row.folder : undefined,
    visitedAt: source === "history" ? row.visitedAt : undefined,
  };
}
