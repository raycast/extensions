import { Action, ActionPanel, Alert, confirmAlert, Icon, Image, Keyboard, List, showToast, Toast } from "@raycast/api";
import { useCachedPromise, useFetch } from "@raycast/utils";
import { useState } from "react";

import { CrosspostForm } from "./components/crosspost-form";
import {
  apiUrl,
  authHeaders,
  insecureUrlError,
  type ListEnvelope,
  type Listing,
  type ListingDetail,
  parseResponse,
  type PlatformListing,
  request,
  type SearchResponse,
  webUrl,
} from "./lib/api";
import { ErrorEmptyView, reportError } from "./lib/errors";
import { formatDate, formatMoney, statusColor, titleCase, toNumber } from "./lib/format";
import { usePlatformNames } from "./lib/hooks";

const PAGE_SIZE = 25;
const STATUSES = [
  { value: "", title: "All Statuses" },
  { value: "active", title: "Active" },
  { value: "draft", title: "Draft" },
  { value: "sold", title: "Sold" },
  { value: "paused", title: "Paused" },
  { value: "archived", title: "Archived" },
];

/** One row, from either GET /v1/listings or a GET /v1/search hit. */
interface Row {
  id: string;
  title: string;
  image: string | null;
  status: string;
  price: string;
  platforms: string[];
}

function fromListing(l: Listing): Row {
  const asking = l.pricing?.avgAsking;
  const price = toNumber(l.price);
  return {
    id: l.id,
    title: l.title || l.name || "Untitled listing",
    image: l.images?.[0] ?? null,
    status: l.status,
    price: asking ? formatMoney(asking.amount, asking.currency) : formatMoney(price, l.currency),
    platforms: [],
  };
}

export function listingUrl(id: string): string {
  return `${webUrl()}/listings/${id}/edit`;
}

export default function SearchListings() {
  const [searchText, setSearchText] = useState("");
  const [status, setStatus] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const platformName = usePlatformNames();
  const query = searchText.trim();
  // An unusable Crossly URL preference: nothing is requested and the view says so.
  const urlError = insecureUrlError();

  // Browsing: the paginated list, newest first.
  const browse = useFetch<ListEnvelope<Listing>, undefined, Row[]>(
    (options: { page: number }) =>
      apiUrl("/listings", { page: options.page + 1, limit: PAGE_SIZE, status: status || undefined }),
    {
      headers: authHeaders(),
      parseResponse: parseResponse<ListEnvelope<Listing>>,
      mapResult: (result: ListEnvelope<Listing>) => ({
        data: result.data.map(fromListing),
        hasMore: result.data.length === PAGE_SIZE,
      }),
      execute: !urlError && query.length === 0,
      keepPreviousData: true,
      onError: (error) => reportError(error, "Couldn't load listings"),
    },
  );

  // Typing: Crossly's own ranked search (SKU, barcode, marketplace URL, then fuzzy title / brand).
  const search = useFetch<SearchResponse, undefined, Row[]>(
    apiUrl("/search", { q: status ? `${query} status:${status}` : query, types: "listings", limit: 50 }),
    {
      headers: authHeaders(),
      parseResponse: parseResponse<SearchResponse>,
      mapResult: (result: SearchResponse) => ({
        data: (result.groups.find((g) => g.type === "listings")?.hits ?? []).map((h): Row => ({
          id: h.id,
          title: h.title || "Untitled listing",
          image: h.imageUrl,
          status: h.status ?? "",
          price: h.amountCents === null ? "—" : formatMoney(h.amountCents / 100, h.currency),
          platforms: h.platforms,
        })),
      }),
      execute: !urlError && query.length > 0,
      keepPreviousData: true,
      onError: (error) => reportError(error, "Search failed"),
    },
  );

  const active = query.length > 0 ? search : browse;
  const rows = (!urlError && active.data) || [];
  const failure = urlError ?? active.error;

  const detail = useCachedPromise(
    (id: string) => request<ListingDetail>("GET", `/listings/${id}`),
    [selectedId ?? ""],
    { execute: !!selectedId, keepPreviousData: false, onError: (error) => reportError(error, "Couldn't load listing") },
  );

  const refresh = () => {
    active.revalidate();
    detail.revalidate();
  };

  return (
    <List
      isLoading={active.isLoading}
      isShowingDetail={rows.length > 0}
      filtering={false}
      throttle
      onSearchTextChange={setSearchText}
      searchBarPlaceholder="Search by title, brand, SKU, barcode or marketplace URL"
      pagination={query.length > 0 ? undefined : browse.pagination}
      onSelectionChange={setSelectedId}
      searchBarAccessory={
        <List.Dropdown tooltip="Status" storeValue onChange={setStatus}>
          {STATUSES.map((s) => (
            <List.Dropdown.Item key={s.value || "all"} value={s.value} title={s.title} />
          ))}
        </List.Dropdown>
      }
    >
      {failure && rows.length === 0 ? (
        <ErrorEmptyView error={failure} onRetry={active.revalidate} />
      ) : (
        <List.EmptyView
          icon={Icon.MagnifyingGlass}
          title={query ? "No Matching Listings" : "No Listings Yet"}
          description={
            query ? "Try a SKU, a brand or part of the title." : "Create one with the Create Listing command."
          }
        />
      )}
      {rows.map((row) => {
        const full = detail.data?.id === row.id ? detail.data : undefined;
        return (
          <List.Item
            key={row.id}
            id={row.id}
            title={row.title}
            icon={row.image ? { source: row.image, mask: Image.Mask.RoundedRectangle } : Icon.Tag}
            accessories={[{ text: row.price }]}
            detail={
              <ListingDetailView row={row} listing={full} isLoading={detail.isLoading} platformName={platformName} />
            }
            actions={<ListingActions row={row} listing={full} platformName={platformName} onChange={refresh} />}
          />
        );
      })}
    </List>
  );
}

function liveRows(listing: ListingDetail | undefined): PlatformListing[] {
  return (listing?.platformListings ?? []).filter((p) => p.status === "active");
}

function ListingDetailView({
  row,
  listing,
  isLoading,
  platformName,
}: {
  row: Row;
  listing: ListingDetail | undefined;
  isLoading: boolean;
  platformName: (id: string) => string;
}) {
  const image = listing?.images?.[0] ?? row.image;
  const description = listing?.description?.trim();
  const markdown = [
    `## ${row.title.replace(/[#*_`[\]]/g, "")}`,
    image ? `![](${encodeURI(image)}?raycast-height=220)` : "",
    description ? description.slice(0, 600) + (description.length > 600 ? "…" : "") : "",
  ]
    .filter(Boolean)
    .join("\n\n");
  const platforms = listing?.platformListings ?? [];

  return (
    <List.Item.Detail
      isLoading={isLoading && !listing}
      markdown={markdown}
      metadata={
        <List.Item.Detail.Metadata>
          <List.Item.Detail.Metadata.Label title="Price" text={row.price} />
          <List.Item.Detail.Metadata.TagList title="Status">
            <List.Item.Detail.Metadata.TagList.Item
              text={titleCase(listing?.status ?? row.status) || "Unknown"}
              color={statusColor(listing?.status ?? row.status)}
            />
          </List.Item.Detail.Metadata.TagList>
          {listing?.sku ? <List.Item.Detail.Metadata.Label title="SKU" text={listing.sku} /> : null}
          {listing?.brand ? <List.Item.Detail.Metadata.Label title="Brand" text={listing.brand} /> : null}
          {listing?.size ? <List.Item.Detail.Metadata.Label title="Size" text={listing.size} /> : null}
          {listing?.condition ? (
            <List.Item.Detail.Metadata.Label title="Condition" text={titleCase(listing.condition)} />
          ) : null}
          {listing ? (
            <List.Item.Detail.Metadata.Label
              title="Quantity"
              text={`${listing.quantityAvailable} of ${listing.quantity} available`}
            />
          ) : null}
          <List.Item.Detail.Metadata.Separator />
          {platforms.length === 0 && listing ? (
            <List.Item.Detail.Metadata.Label title="Marketplaces" text="Not posted anywhere yet" />
          ) : null}
          {platforms.map((p) =>
            p.platformListingUrl ? (
              <List.Item.Detail.Metadata.Link
                key={p.id}
                title={`${platformName(p.platform)} · ${titleCase(p.status)}`}
                text="Open"
                target={p.platformListingUrl}
              />
            ) : (
              <List.Item.Detail.Metadata.Label key={p.id} title={platformName(p.platform)} text={titleCase(p.status)} />
            ),
          )}
          {!listing && row.platforms.length > 0 ? (
            <List.Item.Detail.Metadata.TagList title="Marketplaces">
              {row.platforms.map((p) => (
                <List.Item.Detail.Metadata.TagList.Item key={p} text={platformName(p)} />
              ))}
            </List.Item.Detail.Metadata.TagList>
          ) : null}
          {listing ? (
            <>
              <List.Item.Detail.Metadata.Separator />
              <List.Item.Detail.Metadata.Label title="Created" text={formatDate(listing.createdAt)} />
              {listing.soldAt ? (
                <List.Item.Detail.Metadata.Label title="Sold" text={formatDate(listing.soldAt)} />
              ) : null}
            </>
          ) : null}
        </List.Item.Detail.Metadata>
      }
    />
  );
}

function ListingActions({
  row,
  listing,
  platformName,
  onChange,
}: {
  row: Row;
  listing: ListingDetail | undefined;
  platformName: (id: string) => string;
  onChange: () => void;
}) {
  const live = liveRows(listing);

  async function delist(platform?: PlatformListing) {
    const where = platform
      ? platformName(platform.platform)
      : `${live.length} marketplace${live.length === 1 ? "" : "s"}`;
    const confirmed = await confirmAlert({
      title: platform ? `Delist from ${where}?` : "Delist Everywhere?",
      message: `"${row.title}" will be taken down from ${where}. You can relist it from Crossly later.`,
      icon: Icon.Trash,
      primaryAction: { title: "Delist", style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) return;
    const toast = await showToast({ style: Toast.Style.Animated, title: "Delisting…" });
    try {
      // Name the live copies explicitly: without a filter the API fans out to every row, ended ones included.
      const targets = platform ? [platform] : live;
      const res = await request<{ jobs: { platform: string; jobId: string }[] }>("DELETE", `/listings/${row.id}`, {
        query: { platformListingIds: targets.map((p) => p.id).join(",") },
      });
      toast.style = Toast.Style.Success;
      toast.title = "Delist queued";
      toast.message = `Crossly is taking it down from ${res.jobs.map((j) => platformName(j.platform)).join(", ") || where}.`;
      onChange();
    } catch (error) {
      toast.hide();
      await reportError(error, "Couldn't delist");
    }
  }

  return (
    <ActionPanel>
      <ActionPanel.Section>
        <Action.OpenInBrowser title="Open in Crossly" url={listingUrl(row.id)} />
        {live
          .filter((p) => p.platformListingUrl)
          .map((p) => (
            <Action.OpenInBrowser
              key={p.id}
              title={`Open on ${platformName(p.platform)}`}
              url={p.platformListingUrl as string}
            />
          ))}
      </ActionPanel.Section>
      <ActionPanel.Section>
        <Action.CopyToClipboard
          title="Copy Crossly Link"
          content={listingUrl(row.id)}
          shortcut={Keyboard.Shortcut.Common.CopyDeeplink}
        />
        {live.length > 0 && live[0].platformListingUrl ? (
          <Action.CopyToClipboard
            title={`Copy ${platformName(live[0].platform)} Link`}
            content={live[0].platformListingUrl}
            shortcut={{
              macOS: { modifiers: ["cmd", "shift"], key: "l" },
              Windows: { modifiers: ["ctrl", "shift"], key: "l" },
            }}
          />
        ) : null}
        {listing?.sku ? (
          <Action.CopyToClipboard title="Copy SKU" content={listing.sku} shortcut={Keyboard.Shortcut.Common.CopyName} />
        ) : null}
        <Action.CopyToClipboard title="Copy Title" content={row.title} />
      </ActionPanel.Section>
      <ActionPanel.Section>
        {listing && listing.status !== "sold" ? (
          <Action.Push
            title="Crosspost to More Marketplaces"
            icon={Icon.Plus}
            shortcut={Keyboard.Shortcut.Common.New}
            target={<CrosspostForm listing={listing} onDone={onChange} />}
          />
        ) : null}
        {live.length > 0 ? (
          <Action
            title="Delist Everywhere"
            icon={Icon.Trash}
            style={Action.Style.Destructive}
            shortcut={Keyboard.Shortcut.Common.Remove}
            onAction={() => delist()}
          />
        ) : null}
        {live.length > 1 ? (
          <ActionPanel.Submenu title="Delist from…" icon={Icon.MinusCircle}>
            {live.map((p) => (
              <Action
                key={p.id}
                title={platformName(p.platform)}
                icon={Icon.Trash}
                style={Action.Style.Destructive}
                onAction={() => delist(p)}
              />
            ))}
          </ActionPanel.Submenu>
        ) : null}
      </ActionPanel.Section>
      <ActionPanel.Section>
        <Action
          title="Refresh"
          icon={Icon.ArrowClockwise}
          shortcut={Keyboard.Shortcut.Common.Refresh}
          onAction={onChange}
        />
      </ActionPanel.Section>
    </ActionPanel>
  );
}
