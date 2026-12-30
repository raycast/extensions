import { Icon, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useState } from "react";
import { LinkActions } from "./components/LinkActions";
import { LoadErrorActions } from "./components/LoadErrorActions";
import { flynClient, withFlynAuth } from "./lib/auth";
import { formatCount } from "./lib/analytics";
import { errorMessage } from "./lib/errors";
import { FlynLink } from "./lib/flyn-api";
import { displayUrl } from "./lib/url";

const PAGE_SIZE = 50;

function LinkDetail({ link }: { link: FlynLink }) {
  return (
    <List.Item.Detail
      metadata={
        <List.Item.Detail.Metadata>
          <List.Item.Detail.Metadata.Label title="Short Link" text={displayUrl(link.shortUrl)} />
          <List.Item.Detail.Metadata.Label title="Destination" text={link.url} />
          <List.Item.Detail.Metadata.Separator />
          <List.Item.Detail.Metadata.Label title="Human Clicks" text={formatCount(link.clicks)} />
          <List.Item.Detail.Metadata.Label title="QR Scans" text={formatCount(link.qrScans)} />
          <List.Item.Detail.Metadata.Label title="Bot Clicks Filtered" text={formatCount(link.botClicks)} />
          <List.Item.Detail.Metadata.Label title="All Clicks" text={formatCount(link.totalClicks)} />
          {link.conversionTracking ? (
            <List.Item.Detail.Metadata.Label title="Conversions" text={formatCount(link.conversions)} />
          ) : null}
          <List.Item.Detail.Metadata.Separator />
          <List.Item.Detail.Metadata.Label title="Status" text={link.status} />
          <List.Item.Detail.Metadata.Label title="Created" text={new Date(link.createdAt).toLocaleString()} />
          {link.tags?.length ? (
            <List.Item.Detail.Metadata.TagList title="Tags">
              {link.tags.map((tag) => (
                <List.Item.Detail.Metadata.TagList.Item key={tag} text={tag} />
              ))}
            </List.Item.Detail.Metadata.TagList>
          ) : null}
        </List.Item.Detail.Metadata>
      }
    />
  );
}

function LinkAnalytics() {
  const [searchText, setSearchText] = useState("");

  // Not cached on disk: after a change of account, no list of the earlier one may show.
  const { data, isLoading, error, pagination, revalidate } = usePromise(
    (search: string) => async (options: { page: number }) => {
      const result = await flynClient().listLinks({
        search,
        page: options.page + 1,
        limit: PAGE_SIZE,
        sort: "clicks",
        order: "desc",
      });
      return { data: result.links, hasMore: result.pagination.hasMore };
    },
    [searchText],
  );

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={!error && (data?.length ?? 0) > 0}
      onSearchTextChange={setSearchText}
      searchBarPlaceholder="Filter links, most clicked first"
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
          icon={Icon.BarChart}
          title={searchText ? "No matching links" : "No links yet"}
          description="Clicks show up here once your links get visitors."
        />
      )}
      {(error ? [] : (data ?? [])).map((link) => (
        <List.Item
          key={link.id}
          icon={Icon.BarChart}
          title={link.title || link.slug}
          accessories={[{ text: formatCount(link.clicks), tooltip: "Human clicks" }]}
          detail={<LinkDetail link={link} />}
          actions={<LinkActions link={link} onReload={revalidate} primary="analytics" />}
        />
      ))}
    </List>
  );
}

export default withFlynAuth(LinkAnalytics);
