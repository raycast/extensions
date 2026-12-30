import { Color, Icon, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useState } from "react";
import { LinkActions } from "./components/LinkActions";
import { LoadErrorActions } from "./components/LoadErrorActions";
import { flynClient, withFlynAuth } from "./lib/auth";
import { formatCount } from "./lib/analytics";
import { errorMessage } from "./lib/errors";
import { displayUrl } from "./lib/url";

const PAGE_SIZE = 50;

function SearchLinks() {
  const [searchText, setSearchText] = useState("");

  // Not cached on disk: after a change of account, no list of the earlier one may show.
  const { data, isLoading, error, pagination, revalidate } = usePromise(
    (search: string) => async (options: { page: number }) => {
      const result = await flynClient().listLinks({
        search,
        page: options.page + 1,
        limit: PAGE_SIZE,
        sort: "created_at",
        order: "desc",
      });
      return { data: result.links, hasMore: result.pagination.hasMore };
    },
    [searchText],
  );

  return (
    <List
      isLoading={isLoading}
      onSearchTextChange={setSearchText}
      searchBarPlaceholder="Search by back-half, destination or title"
      throttle
      pagination={pagination}
    >
      {error ? (
        <List.EmptyView
          icon={Icon.Warning}
          title="Could not load your links"
          description={errorMessage(error)}
          actions={<LoadErrorActions onRetry={revalidate} />}
        />
      ) : (
        <List.EmptyView
          icon={Icon.Link}
          title={searchText ? "No matching links" : "No links yet"}
          description={searchText ? "Try another search." : "Use the Shorten URL command to create your first link."}
        />
      )}
      {(error ? [] : (data ?? [])).map((link) => (
        <List.Item
          key={link.id}
          icon={{ source: Icon.Link, tintColor: link.status === "active" ? Color.Green : Color.SecondaryText }}
          title={displayUrl(link.shortUrl)}
          subtitle={link.title && link.title !== link.slug ? link.title : displayUrl(link.url)}
          keywords={[link.slug, link.url, ...(link.tags ?? [])]}
          accessories={[
            ...(link.status !== "active" ? [{ tag: { value: link.status, color: Color.Orange } }] : []),
            { icon: Icon.Eye, text: formatCount(link.clicks), tooltip: "Human clicks" },
            { date: new Date(link.createdAt), tooltip: `Created ${new Date(link.createdAt).toLocaleString()}` },
          ]}
          actions={<LinkActions link={link} onReload={revalidate} />}
        />
      ))}
    </List>
  );
}

export default withFlynAuth(SearchLinks);
