import { Action, ActionPanel, Color, Icon, Keyboard, List } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { ReactNode, useState } from "react";
import { Business, Review, ReviewFilters } from "../lib/api";
import { client, useBusinesses } from "../lib/business";
import { authorName, businessLabel, excerpt, hasReply, parseDate, ratingLabel, siteName } from "../lib/format";
import { ChangeBusinessSubmenu, PreferencesAction } from "./BusinessActions";
import { ErrorEmptyView, NoBusinessEmptyView } from "./ErrorView";
import { ReviewActions } from "./ReviewActions";

type FilterId = "all" | "needs-reply" | "5" | "4" | "3" | "2" | "1" | "low";

const FILTERS: { id: FilterId; title: string }[] = [
  { id: "all", title: "All Reviews" },
  { id: "needs-reply", title: "Needs Reply" },
  { id: "low", title: "1 to 2 Stars" },
  { id: "5", title: "5 Stars" },
  { id: "4", title: "4 Stars" },
  { id: "3", title: "3 Stars" },
  { id: "2", title: "2 Stars" },
  { id: "1", title: "1 Star" },
];

function toFilters(id: FilterId, search: string): ReviewFilters {
  const filters: ReviewFilters = { search };
  if (id === "needs-reply") {
    filters.needsReply = true;
  } else if (id === "low") {
    filters.minRating = 1;
    filters.maxRating = 2;
  } else if (id !== "all") {
    filters.minRating = Number(id);
    filters.maxRating = Number(id);
  }
  return filters;
}

export function ReviewList(props: { initialFilter?: FilterId; primary?: "detail" | "draft" }) {
  const { businesses, business, isLoading: loadingBusinesses, error, setBusiness, revalidate } = useBusinesses();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<FilterId>(props.initialFilter ?? "all");

  const reviews = useCachedPromise(
    (company: string, filterId: FilterId, text: string) => async (options: { cursor?: string }) => {
      const page = await client().searchReviews(company, { ...toFilters(filterId, text), cursor: options.cursor });
      // Each row keeps the business it was fetched for.
      const data = page.reviews.map((review) => ({ company, review }));
      return { data, hasMore: page.nextCursor !== null, cursor: page.nextCursor ?? undefined };
    },
    [business?.uuid ?? "", filter, search],
    { execute: Boolean(business), keepPreviousData: true },
  );

  // Results stay visible while the search text changes, but never under another business.
  const rows = (reviews.data ?? []).filter((row) => row.company === business?.uuid).map((row) => row.review);

  const reviewsError: Error | undefined = reviews.error;
  const reviewsLoading = reviews.isLoading;
  const reload = reviews.revalidate;
  const loading = loadingBusinesses || (Boolean(business) && reviews.isLoading);
  const placeholder = business ? `Search reviews of ${businessLabel(business)}` : "Search reviews";

  const extraActions = (
    <ActionPanel.Section>
      <ChangeBusinessSubmenu businesses={businesses} current={business} onChange={setBusiness} />
      <Action
        title="Reload"
        icon={Icon.ArrowClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={reviews.revalidate}
      />
      <PreferencesAction />
    </ActionPanel.Section>
  );

  return (
    <List
      isLoading={loading}
      filtering={false}
      throttle
      onSearchTextChange={setSearch}
      searchBarPlaceholder={placeholder}
      pagination={reviews.pagination}
      searchBarAccessory={
        <List.Dropdown tooltip="Filter Reviews" value={filter} onChange={(value) => setFilter(value as FilterId)}>
          {FILTERS.map((item) => (
            <List.Dropdown.Item key={item.id} value={item.id} title={item.title} />
          ))}
        </List.Dropdown>
      }
    >
      {error ? (
        <ErrorEmptyView error={error} onRetry={revalidate} />
      ) : !loadingBusinesses && !business ? (
        <NoBusinessEmptyView />
      ) : reviewsError && !reviewsLoading ? (
        <ErrorEmptyView error={reviewsError} onRetry={reload} />
      ) : !loading && rows.length === 0 ? (
        <List.EmptyView
          icon={filter === "needs-reply" ? Icon.CheckCircle : Icon.MagnifyingGlass}
          title={filter === "needs-reply" && search === "" ? "All Caught Up" : "No Reviews Found"}
          description={
            filter === "needs-reply" && search === ""
              ? "No review of this business needs a reply right now."
              : "Try other words or another filter."
          }
          actions={<ActionPanel>{extraActions}</ActionPanel>}
        />
      ) : (
        <List.Section title={business ? businessLabel(business) : undefined}>
          {rows.map((review) =>
            business ? (
              <ReviewItem
                key={review.uuid}
                business={business}
                review={review}
                primary={props.primary}
                extra={extraActions}
              />
            ) : null,
          )}
        </List.Section>
      )}
    </List>
  );
}

function ReviewItem(props: { business: Business; review: Review; primary?: "detail" | "draft"; extra: ReactNode }) {
  const { review } = props;
  const text = review.text?.trim() ? review.text : review.text_notice;
  const accessories: List.Item.Accessory[] = [];
  if (review.needs_reply) {
    accessories.push({ tag: { value: "Needs reply", color: Color.Orange } });
  } else if (hasReply(review)) {
    accessories.push({ icon: { source: Icon.Reply, tintColor: Color.Green }, tooltip: "Replied" });
  }
  accessories.push({ text: siteName(review) });
  const date = parseDate(review.published_at);
  if (date) {
    accessories.push({ date, tooltip: date.toLocaleString("en-US") });
  }
  return (
    <List.Item
      icon={{ source: Icon.Person, tintColor: (review.rating ?? 5) <= 2 ? Color.Red : Color.SecondaryText }}
      title={authorName(review)}
      subtitle={`${ratingLabel(review)}  ${excerpt(text)}`}
      keywords={[siteName(review)]}
      accessories={accessories}
      actions={<ReviewActions business={props.business} review={review} primary={props.primary} extra={props.extra} />}
    />
  );
}
