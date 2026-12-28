import path from "path";
import { useMemo, useRef, useState } from "react";
import { useCachedPromise, useCachedState } from "@raycast/utils";
import { BASE_URL } from "../config";
import { useQuery, webdavRequest } from "../nextcloud";
import { getPreferences } from "../preferences";
import { getPreferenceValues } from "@raycast/api";
import { filterEntries, fold } from "./filter";
const { files_owner } = getPreferenceValues<Preferences.Search>();

// Accounts with more files keep searching on the server.
const MAX_INDEX_SIZE = 20_000;
// The server drops some rows, such as the root folder, after it applies the limit.
// Asking for more than we accept keeps a truncated list from looking complete.
const INDEX_REQUEST_LIMIT = 25_000;
// Raycast evicts cache entries beyond 10 MB, which long paths can reach with fewer files.
const MAX_INDEX_BYTES = 8_000_000;
// How long to search on the server before checking whether the list has become small enough.
const TOO_LARGE_RETRY_MS = 24 * 60 * 60 * 1000;

type propStat = {
  "d:prop": { "oc:fileid": number; "d:getcontenttype": string; "oc:size": number };
  "d:status": string;
};

/** Filters a cached list of all files in memory. Asks the server instead while there is no such list. */
export function useSearch() {
  const [query, setQuery] = useState("");
  const { index, isLoading: isIndexLoading } = useFileIndex();
  const isLive = !index;

  const live = useQuery((signal) => performSearch(signal, isLive ? query : ""), [isLive, query]);

  const names = useMemo(() => index?.map((entry) => fold(path.basename(entry.fullpath))) ?? [], [index]);
  const matches = useMemo(() => filterEntries(index ?? [], names, query), [index, names, query]);

  return {
    search: setQuery,
    isLive,
    isLoading: isLive ? live.isLoading : isIndexLoading,
    results: isLive ? (live.data ?? []) : matches,
  };
}

/** The list comes from the cache at once and is refreshed in the background on every launch. */
function useFileIndex() {
  const { username, scope = "" } = getPreferences();
  const account = [BASE_URL, username, files_owner || username, scope];
  const [tooLargeAt, setTooLargeAt] = useCachedState(`index-too-large-at:${account.join("|")}`, 0);
  const abortable = useRef<AbortController>(null);

  const { data, error, isLoading } = useCachedPromise(
    // The arguments give each account its own cache entry.
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    (..._account: string[]) => fetchIndex(abortable.current?.signal),
    account,
    {
      abortable,
      execute: Date.now() - tooLargeAt > TOO_LARGE_RETRY_MS,
      onData: (index) => setTooLargeAt(index === null ? Date.now() : 0),
      // Replaces the default toast. Search then runs on the server and reports its own errors.
      onError: (error) => console.error("Could not refresh the file list:", error),
    },
  );

  // After a failed refresh the cached list may show deleted files or miss new ones.
  return { index: error ? undefined : data, isLoading };
}

/** Returns null if the list is too large to cache. */
async function fetchIndex(signal?: AbortSignal): Promise<SearchResult[] | null> {
  const { scope, username } = getPreferences();
  const body = makeBodyForSearch({ username, pattern: "%", scope, limit: INDEX_REQUEST_LIMIT });
  const results = toSearchResults(await webdavRequest({ body, signal, method: "SEARCH" }));
  const isTooLarge = results.length > MAX_INDEX_SIZE || Buffer.byteLength(JSON.stringify(results)) > MAX_INDEX_BYTES;
  return isTooLarge ? null : results;
}

function makeBodyForSearch({
  username,
  pattern,
  scope = "",
  limit,
}: {
  username: string;
  pattern: string;
  scope?: string;
  limit?: number;
}) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<d:searchrequest xmlns:d="DAV:" xmlns:oc="http://owncloud.org/ns">
  <d:basicsearch>
    <d:select>
      <d:prop>
        <oc:fileid/>
        <d:displayname/>
        <d:getcontenttype/>
        <oc:size/>
      </d:prop>
    </d:select>
    <d:from>
      <d:scope>
        <d:href>/files/${encodeURIComponent(files_owner || username)}/${scope.replace(/^\/+/, "")}</d:href>
        <d:depth>infinity</d:depth>
      </d:scope>
    </d:from>
    <d:where>
        <d:like>
          <d:prop>
            <d:displayname/>
          </d:prop>
          <d:literal>${pattern}</d:literal>
        </d:like>
    </d:where>
    <d:orderby/>
    ${limit ? `<d:limit><d:nresults>${limit}</d:nresults></d:limit>` : ""}
  </d:basicsearch>
</d:searchrequest>`;
}

async function performSearch(signal: AbortSignal, query?: string): Promise<SearchResult[]> {
  if (!query || query.length === 0) return [];

  const { scope, username } = getPreferences();
  const body = makeBodyForSearch({ username, pattern: `%${query.replace(/%/g, "\\%")}%`, scope });
  return toSearchResults(await webdavRequest({ body, signal, method: "SEARCH" }));
}

function toSearchResults(items: Awaited<ReturnType<typeof webdavRequest>>): SearchResult[] {
  const availableItems = items.filter((item) => {
    const propStat = item["d:propstat"] instanceof Array ? (item["d:propstat"] as propStat[])[0] : item["d:propstat"];
    return propStat["d:status"].includes(`200 OK`);
  });

  const res = availableItems.map((item: { "d:href": string; "d:propstat": propStat | propStat[] }) => {
    const href = item["d:href"];
    const match = /^\/remote.php\/dav\/files\/[^/]+?\/(.+?)$/.exec(href);
    if (!match) throw new Error("Invalid href: " + href);
    const fullpath = "/" + decodeURIComponent(match[1]);
    const propStat = item["d:propstat"] instanceof Array ? (item["d:propstat"] as propStat[])[0] : item["d:propstat"];
    const prop = propStat["d:prop"];
    const fileId = prop["oc:fileid"];
    const contentType = prop["d:getcontenttype"];
    const size = prop["oc:size"];

    return {
      fullpath,
      fileId,
      contentType,
      size,
    };
  });

  return res;
}

export interface SearchResult {
  fullpath: string;
  fileId: number;
  contentType: string;
  size: number;
}
