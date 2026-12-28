import { Action, ActionPanel, Icon, Image, List, Keyboard } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useRef, useState } from "react";
import { Found, SITE } from "./zinnhub";

/** The label that tells our own website where a visit came from. Nothing else is counted. */
export function tagged(url: string): string {
  const u = new URL(url);
  u.searchParams.set("utm_source", "raycast");
  u.searchParams.set("utm_medium", "extension");
  return u.href;
}

export function OpenActions(props: { url: string; copy?: { title: string; content: string } }) {
  return (
    <ActionPanel>
      <Action.OpenInBrowser icon={Icon.Globe} url={tagged(props.url)} />
      <Action.CopyToClipboard icon={Icon.Link} title="Copy Link" content={props.url} />
      {props.copy ? (
        <Action.CopyToClipboard
          icon={Icon.Clipboard}
          title={props.copy.title}
          content={props.copy.content}
          shortcut={Keyboard.Shortcut.Common.Copy}
        />
      ) : null}
    </ActionPanel>
  );
}

export const picture = (source: string | undefined, fallback: Icon): Image.ImageLike =>
  source ? { source, fallback, mask: Image.Mask.RoundedRectangle } : fallback;

/** The one list all three searches use: results while typing, a section title with the count, clear empty and error texts. */
export function SearchList<T extends { id: string }>(props: {
  /** Part of the cache key: the commands share one cache, and the same words must not bring another command's rows. */
  kind: "services" | "launches" | "jobs";
  search: (q: string, signal?: AbortSignal) => Promise<Found<T>>;
  row: (item: T) => React.ReactNode;
  placeholder: string;
  start?: string;
  all: (q: string) => string;
}) {
  const [query, setQuery] = useState("");
  const abortable = useRef<AbortController | null>(null);
  const { data, error, isLoading, revalidate } = useCachedPromise(
    (_kind: string, q: string) => props.search(q, abortable.current?.signal),
    [props.kind, query.trim()],
    { abortable, keepPreviousData: true },
  );
  // After a failed search the old results go, so the error and Try Again are seen.
  const rows = error ? [] : (data?.rows ?? []);
  const more = tagged(SITE + props.all(encodeURIComponent(query.trim())));
  return (
    <List isLoading={isLoading} onSearchTextChange={setQuery} searchBarPlaceholder={props.placeholder} throttle>
      {rows.length > 0 ? (
        <List.Section
          title={query.trim() ? "Results" : props.start}
          subtitle={data && data.total > rows.length ? `${rows.length} of ${data.total.toLocaleString("en-US")}` : ""}
        >
          {rows.map(props.row)}
        </List.Section>
      ) : null}
      {data && data.total > rows.length && rows.length > 0 ? (
        <List.Item
          icon={Icon.Globe}
          title="See All on Zinn Hub"
          actions={
            <ActionPanel>
              <Action.OpenInBrowser icon={Icon.Globe} url={more} />
            </ActionPanel>
          }
        />
      ) : null}
      {!isLoading && rows.length === 0 ? (
        <List.EmptyView
          icon={error ? Icon.Warning : Icon.MagnifyingGlass}
          title={error ? "Could Not Load" : query.trim() || props.start ? "Nothing Found" : "What Do You Need?"}
          description={error ? error.message : query.trim() ? "Try fewer or other words." : props.placeholder}
          actions={
            <ActionPanel>
              {error ? <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={revalidate} /> : null}
              <Action.OpenInBrowser icon={Icon.Globe} title="Open Zinn Hub" url={more} />
            </ActionPanel>
          }
        />
      ) : null}
    </List>
  );
}
