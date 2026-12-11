import { useRef } from "react";
import { useCachedPromise } from "@raycast/utils";
import { search } from "./bibleGatewayApi";

export function useBibleSearch(query: { search?: string; version?: string }) {
  const abortable = useRef<AbortController>(null);
  return useCachedPromise(
    (searchText: string, version: string) => search(searchText, version, abortable.current?.signal),
    [query.search ?? "", query.version ?? ""],
    {
      execute: Boolean(query.search && query.version),
      abortable,
    },
  );
}
