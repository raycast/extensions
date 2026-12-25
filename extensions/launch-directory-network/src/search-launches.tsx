import { Action, ActionPanel, Icon, Keyboard, List } from "@raycast/api";
import { getFavicon, useCachedPromise } from "@raycast/utils";
import { useState } from "react";
import { escapeMarkdown, Launch, productUrl, SearchResult, searchLaunches, Sort, totalVotes } from "./api";

// An empty search has no relevance order, so it browses the newest launches instead.
async function runSearch(q: string, s: Sort): Promise<SearchResult> {
  return searchLaunches(q, q.trim() || s !== "relevance" ? s : "newest");
}

export default function Command() {
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<Sort>("relevance");
  const { data, error, isLoading, revalidate } = useCachedPromise<typeof runSearch, undefined>(
    runSearch,
    [search, sort],
    {
      keepPreviousData: true,
    },
  );
  // A failed search shows its error and Try Again, never the previous query's results.
  const items: Launch[] = error ? [] : (data?.items ?? []);
  return (
    <List
      isLoading={isLoading}
      throttle
      isShowingDetail={items.length > 0}
      onSearchTextChange={setSearch}
      searchBarPlaceholder="Search launches on all network sites"
      searchBarAccessory={
        <List.Dropdown tooltip="Sort" value={sort} onChange={(v) => setSort(v as Sort)}>
          <List.Dropdown.Item title="Best Match" value="relevance" />
          <List.Dropdown.Item title="Newest" value="newest" />
          <List.Dropdown.Item title="Most Voted" value="votes" />
        </List.Dropdown>
      }
    >
      <List.EmptyView
        icon={error ? Icon.Warning : Icon.MagnifyingGlass}
        title={error ? "Could not search launches" : "No launch matches"}
        description={error ? error.message : "Try other words, or clear the search to see the newest launches."}
        actions={
          error ? (
            <ActionPanel>
              <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={revalidate} />
            </ActionPanel>
          ) : undefined
        }
      />
      <List.Section
        title={search.trim() ? "Results" : sort === "votes" ? "Most Voted Launches" : "Newest Launches"}
        subtitle={data && !error ? `${items.length} from ${data.sites_searched} sites` : undefined}
      >
        {items.map((launch, i) => (
          <LaunchItem key={`${launch.domain ?? launch.name}-${i}`} launch={launch} />
        ))}
      </List.Section>
    </List>
  );
}

function LaunchItem({ launch }: { launch: Launch }) {
  const site = productUrl(launch);
  const first = launch.found_on[0];
  const markdown = [
    `## ${escapeMarkdown(launch.name)}`,
    escapeMarkdown(launch.tagline ?? ""),
    "",
    "**Live on**",
    ...launch.found_on.map(
      (f) => `- [${escapeMarkdown(f.site_name)}](<${encodeURI(f.url)}>) · ${f.votes} vote${f.votes === 1 ? "" : "s"}`,
    ),
  ].join("\n");
  return (
    <List.Item
      title={launch.name}
      icon={launch.domain ? getFavicon(`https://${launch.domain}`, { fallback: Icon.Rocket }) : Icon.Rocket}
      keywords={[launch.domain ?? "", launch.tagline ?? ""]}
      accessories={[{ text: `${launch.found_on.length}`, icon: Icon.Globe, tooltip: "Sites it is live on" }]}
      detail={
        <List.Item.Detail
          markdown={markdown}
          metadata={
            <List.Item.Detail.Metadata>
              {launch.domain ? <List.Item.Detail.Metadata.Label title="Domain" text={launch.domain} /> : null}
              <List.Item.Detail.Metadata.Label title="Votes" text={String(totalVotes(launch))} />
              <List.Item.Detail.Metadata.Label title="Sites" text={String(launch.found_on.length)} />
            </List.Item.Detail.Metadata>
          }
        />
      }
      actions={
        <ActionPanel>
          {first ? (
            <Action.OpenInBrowser title={`Open on ${first.site_name}`} icon={Icon.Rocket} url={first.url} />
          ) : null}
          {site ? (
            <Action.OpenInBrowser
              title="Open Product Website"
              icon={Icon.Link}
              url={site}
              shortcut={Keyboard.Shortcut.Common.Open}
            />
          ) : null}
          {launch.found_on.length > 1 ? (
            <ActionPanel.Submenu title="Open on Another Site" icon={Icon.Globe}>
              {launch.found_on.slice(1).map((f) => (
                <Action.OpenInBrowser key={f.site} title={f.site_name} icon={Icon.Globe} url={f.url} />
              ))}
            </ActionPanel.Submenu>
          ) : null}
          {first ? (
            <Action.CopyToClipboard
              title="Copy Launch Page URL"
              icon={Icon.Clipboard}
              content={first.url}
              shortcut={Keyboard.Shortcut.Common.Copy}
            />
          ) : null}
        </ActionPanel>
      }
    />
  );
}
