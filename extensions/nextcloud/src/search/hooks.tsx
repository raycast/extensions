import path from "path";
import { useEffect, useMemo, useRef, useState } from "react";
import { showFailureToast, useCachedPromise, useCachedState } from "@raycast/utils";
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

  const names = useMemo(() => index?.map((entry) => fold(entry.filename)) ?? [], [index]);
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
  const account = [BASE_URL, files_owner || username, scope];
  const [isTooLarge, setIsTooLarge] = useCachedState(`index-too-large:${account.join("|")}`, false);
  const abortable = useRef<AbortController>(null);

  const { data, error, isLoading } = useCachedPromise(
    // The arguments give each account its own cache entry.
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    (..._account: string[]) => fetchIndex(abortable.current?.signal),
    account,
    {
      abortable,
      execute: !isTooLarge,
      onData: (index) => setIsTooLarge(index === null),
      // Replaces the default toast. Without a cached list, search runs on the server and reports its own errors.
      onError: (error) => console.error("Could not refresh the file list:", error),
    },
  );

  useEffect(() => {
    if (error && data) showFailureToast(error, { title: "Could not refresh the file list" });
  }, [error]);

  return { index: data, isLoading };
}

/** Returns null if the account has too many files to index. */
async function fetchIndex(signal?: AbortSignal): Promise<SearchResult[] | null> {
  const { scope, username } = getPreferences();
  const body = makeBodyForSearch({ username, pattern: "%", scope, limit: INDEX_REQUEST_LIMIT });
  const results = toSearchResults(await webdavRequest({ body, signal, method: "SEARCH" }));
  return results.length > MAX_INDEX_SIZE ? null : results;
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
    const dirname = path.dirname(fullpath);
    const filename = path.basename(fullpath);
    const propStat = item["d:propstat"] instanceof Array ? (item["d:propstat"] as propStat[])[0] : item["d:propstat"];
    const prop = propStat["d:prop"];
    const fileId = prop["oc:fileid"];
    const contentType = prop["d:getcontenttype"];
    const size = prop["oc:size"];

    return {
      fullpath,
      dirname,
      filename,
      fileId,
      contentType,
      size,
    };
  });

  return res;
}

export interface SearchResult {
  fullpath: string;
  dirname: string;
  filename: string;
  fileId: number;
  contentType: string;
  size: number;
}
