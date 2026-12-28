import { parseFolderQuery } from "./folder-query";
import { getPreferenceValues } from "@raycast/api";
import * as React from "react";
import spotlight from "./libs/node-spotlight";
import { SpotlightSearchResult, SpotlightSearchPreferences } from "./types";
import path from "path";
import { safeSearchScope, log, shouldShowPath } from "./utils";

const folderSpotlightSearchAttributes = [
  "kMDItemDisplayName",
  "kMDItemFSCreationDate",
  "kMDItemFSName",
  "kMDItemFSSize",
  "kMDItemPath",
  "kMDItemContentModificationDate",
  "kMDItemKind",
  "kMDItemContentType",
  "kMDItemLastUsedDate",
  "kMDItemUseCount",
];

export async function searchSpotlight(
  input: string,
  searchScope: "pinned" | "user" | "all",
  abortable?: React.MutableRefObject<AbortController | null | undefined>,
): Promise<SpotlightSearchResult[]> {
  const { term: search, excludes } = parseFolderQuery(input);
  if (!search) return [];

  log("debug", "searchSpotlight", "Starting search with parameters", {
    search,
    searchScope,
    abortable: !!abortable?.current,
  });

  const { maxResults, filterLibraryFolders } = getPreferenceValues<SpotlightSearchPreferences>();
  // Keep the controller for this specific search, even if a caller later
  // replaces its ref with a controller for another search.
  const controller = abortable?.current ?? new AbortController();
  if (maxResults <= 0 || controller.signal.aborted) return [];
  const isExactSearch = search.startsWith("[") && search.endsWith("]");

  const searchFilter = isExactSearch
    ? ["kMDItemContentType=='public.folder'", `kMDItemDisplayName == '${search.replace(/[[|\]]/gi, "")}'`]
    : ["kMDItemContentType=='public.folder'", `kMDItemDisplayName = "*${search}*"cd`];

  log("debug", "searchSpotlight", "Generated search filter", {
    filter: searchFilter,
    isExactSearch,
    maxResults,
  });

  try {
    log("debug", "searchSpotlight", "Executing Spotlight search");

    const results = await new Promise<SpotlightSearchResult[]>((resolve, reject) => {
      const searchResults: SpotlightSearchResult[] = [];
      let resultsCount = 0;
      let reachedLimit = false;

      const searchStream = spotlight(
        search,
        safeSearchScope(searchScope),
        searchFilter,
        folderSpotlightSearchAttributes as string[],
        { current: controller },
      );

      searchStream.on("data", (result: SpotlightSearchResult) => {
        // Count only results that can actually be displayed; hidden Library
        // folders and out-of-scope matches must not starve cloud folders.
        if (
          reachedLimit ||
          controller.signal.aborted ||
          excludes(result.path) ||
          (searchScope === "user" && !result.path.startsWith("/Users/")) ||
          !shouldShowPath(result.path, !filterLibraryFolders)
        ) {
          return;
        }
        resultsCount++;
        searchResults.push(result);
        log("debug", "searchSpotlight", "Received result", {
          resultCount: resultsCount,
          path: result.path,
        });
        if (resultsCount >= maxResults) {
          // The stream may stall or contain only hidden rows after this.
          // Settle before aborting so no later child error changes the result.
          reachedLimit = true;
          log("debug", "searchSpotlight", "Max results reached, aborting", { maxResults });
          resolve(searchResults);
          controller.abort();
        }
      });

      searchStream.on("end", () => {
        log("debug", "searchSpotlight", "Spotlight search completed", {
          resultCount: searchResults.length,
        });
        resolve(searchResults);
      });

      searchStream.on("error", (error: Error) => {
        if (error.name === "AbortError" || error.message.includes("aborted")) {
          log("debug", "searchSpotlight", "Search aborted", {
            search,
            searchScope,
          });
          resolve(searchResults);
        } else {
          log("error", "searchSpotlight", "Error during search", {
            error,
            search,
            searchScope,
          });
          reject(error);
        }
      });
    });

    const filteredResults = results.map((result: SpotlightSearchResult) => ({
      ...result,
      kMDItemFSName: result.kMDItemFSName || path.basename(result.path),
    }));

    log("debug", "searchSpotlight", "Filtered results", {
      originalCount: results.length,
      filteredCount: filteredResults.length,
      searchScope,
    });

    return filteredResults;
  } catch (error: unknown) {
    if (error instanceof Error && (error.name === "AbortError" || error.message.includes("aborted"))) {
      log("debug", "searchSpotlight", "Search aborted", {
        search,
        searchScope,
      });
    } else {
      log("error", "searchSpotlight", "Error during search", {
        error,
        search,
        searchScope,
      });
    }
    throw error;
  }
}
