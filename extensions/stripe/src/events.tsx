import { useMemo, useRef, useState } from "react";
import type Stripe from "stripe";
import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";
import { showFailureToast, useCachedPromise } from "@raycast/utils";
import { isSameScope, useStripeClient, useStripeDashboard, useStripeScope } from "@src/hooks";
import type { StripeScope } from "@src/hooks/use-stripe-scope";
import { convertTimestampToDate } from "@src/utils";
import { parseStripeError } from "@src/utils/error-handling";
import { STRIPE_PAGE_SIZE } from "@src/lib/pagination";
import { redactSecrets } from "@src/lib/redact-secrets";
import { assertScopeUnchanged } from "@src/lib/scope-guard";
import {
  EVENT_CATEGORY_FILTER_TITLES,
  EVENT_CATEGORY_TYPES,
  eventMatchesCategory,
  mergeEventStreams,
  type EventStreamCursor,
} from "@src/lib/search";
import { groupEvents, toEventViewModel, type EventCategory, type EventViewModel } from "@src/lib/mappers/events";
import { humanize } from "@src/lib/mappers/shared";
import { ListContainer, useAccountScopeLabel, ProfileSwitcherActions, withProfileContext } from "@src/components";
import { SHORTCUTS } from "@src/constants/keyboard-shortcuts";

const CATEGORY_ICONS: Record<EventCategory, { source: Icon; tintColor: Color }> = {
  payment: { source: Icon.Coins, tintColor: Color.Green },
  customer: { source: Icon.Person, tintColor: Color.Blue },
  subscription: { source: Icon.Repeat, tintColor: Color.Purple },
  payout: { source: Icon.BankNote, tintColor: Color.Blue },
  dispute: { source: Icon.ExclamationMark, tintColor: Color.Orange },
  refund: { source: Icon.ArrowUp, tintColor: Color.Red },
  account: { source: Icon.Building, tintColor: Color.Magenta },
  balance: { source: Icon.BankNote, tintColor: Color.Green },
  product: { source: Icon.Box, tintColor: Color.Yellow },
  mandate: { source: Icon.Document, tintColor: Color.Blue },
  setup_intent: { source: Icon.Key, tintColor: Color.Purple },
  source: { source: Icon.Link, tintColor: Color.SecondaryText },
  other: { source: Icon.Circle, tintColor: Color.SecondaryText },
};
const ACTION_REQUIRED_ICON = { source: Icon.ExclamationMark, tintColor: Color.Orange };

/**
 * Action panel for event items.
 * Provides navigation to Stripe Dashboard and copy actions for event and object IDs.
 */
const EventActions = ({ event, dashboardUrl }: { event: EventViewModel; dashboardUrl: string }) => (
  <ActionPanel>
    <Action.OpenInBrowser title="Open in Dashboard" url={`${dashboardUrl}/events/${event.id}`} icon={Icon.Globe} />
    <Action.CopyToClipboard title="Copy Event ID" content={event.id} shortcut={SHORTCUTS.COPY_PRIMARY} />
    <Action.CopyToClipboard title="Copy Event Type" content={event.type} shortcut={SHORTCUTS.COPY_TYPE} />
    {event.object.id && (
      <Action.CopyToClipboard title="Copy Object ID" content={event.object.id} shortcut={SHORTCUTS.COPY_OBJECT_ID} />
    )}
    <ProfileSwitcherActions />
  </ActionPanel>
);

/**
 * Detailed view of a Stripe event.
 * Shows event description, technical type, object details, metadata, and identifiers.
 */
const EventDetail = ({ event }: { event: EventViewModel }) => (
  <List.Item.Detail
    metadata={
      <List.Item.Detail.Metadata>
        <List.Item.Detail.Metadata.Label title="Event" text={event.title} />
        <List.Item.Detail.Metadata.Label title="Technical Type" text={event.type} />
        <List.Item.Detail.Metadata.Label title="Created" text={convertTimestampToDate(event.created)} />
        {event.actionReason && (
          <List.Item.Detail.Metadata.Label
            title="Action Required"
            text={event.actionReason}
            icon={ACTION_REQUIRED_ICON}
          />
        )}
        {event.requestId && <List.Item.Detail.Metadata.Label title="Request ID" text={event.requestId} />}

        <List.Item.Detail.Metadata.Separator />

        <List.Item.Detail.Metadata.Label title="Object Details" />
        <List.Item.Detail.Metadata.Label title="Object ID" text={event.object.id ?? "N/A"} />
        {event.object.amount && <List.Item.Detail.Metadata.Label title="Amount" text={event.object.amount} />}
        {event.statusLabel && <List.Item.Detail.Metadata.Label title="Status" text={event.statusLabel} />}
        {event.object.customerId && <List.Item.Detail.Metadata.Label title="Customer" text={event.object.customerId} />}

        {event.object.metadata.length > 0 && (
          <>
            <List.Item.Detail.Metadata.Separator />
            <List.Item.Detail.Metadata.Label title="Custom Metadata" />
            {event.object.metadata.map(([key, value]) => (
              <List.Item.Detail.Metadata.Label key={key} title={humanize(key)} text={value} />
            ))}
          </>
        )}

        <List.Item.Detail.Metadata.Separator />

        <List.Item.Detail.Metadata.Label title="Identifiers" />
        <List.Item.Detail.Metadata.Label title="Event ID" text={event.id} />
        <List.Item.Detail.Metadata.Label title="Mode" text={event.livemode ? "Live" : "Test"} />
      </List.Item.Detail.Metadata>
    }
  />
);

/**
 * Events View - Displays recent Stripe events organized by category, loaded page by page.
 *
 * Features:
 * - Action Required section highlighting critical events needing attention
 * - Categorized events: Payments, Customers, Subscriptions, Payouts, Disputes, etc.
 * - Human-friendly event descriptions with technical names
 * - Event metadata and object details
 * - Quick navigation to related objects in Stripe Dashboard
 *
 * Useful for monitoring webhook activity, debugging integrations, and tracking account events.
 */
type EventFilter = EventCategory | "all";

const FILTER_ORDER: EventCategory[] = [
  "payment",
  "dispute",
  "refund",
  "customer",
  "subscription",
  "payout",
  "balance",
  "account",
  "product",
  "setup_intent",
  "mandate",
  "source",
  "other",
];

const isEventFilter = (value: string): value is EventFilter =>
  value === "all" || (FILTER_ORDER as string[]).includes(value);

/** How many rounds of requests one load may make to find events of the selected category. */
const MAX_ROUNDS = 4;

/**
 * Loads events page by page, optionally limited to one category. A category maps to one or more type wildcards
 * (`events.list({ type: "invoice.*" })`); several wildcards are listed in parallel and merged newest first.
 */
const useEvents = (category: EventFilter) => {
  const stripe = useStripeClient();
  const scope = useStripeScope();
  const scopeRef = useRef(scope);
  scopeRef.current = scope;

  return useCachedPromise(
    (selected: EventFilter, requested: StripeScope) =>
      async ({ cursor }: { cursor?: EventStreamCursor }) => {
        if (!stripe) return { data: [] as Stripe.Event[], hasMore: false };
        const check = () => assertScopeUnchanged(requested, scopeRef.current, isSameScope);
        const wildcards = selected === "all" ? [] : EVENT_CATEGORY_TYPES[selected];
        const types = wildcards.length > 0 ? wildcards : [""];
        let position: EventStreamCursor = cursor ?? {};
        for (let round = 0; ; round++) {
          check();
          const active = types.filter((type) => !position[type]?.done);
          const pages = await Promise.all(
            active.map(async (type) => {
              const after = position[type]?.after;
              const page = await stripe.events.list({
                limit: STRIPE_PAGE_SIZE,
                ...(type ? { type } : {}),
                ...(after ? { starting_after: after } : {}),
              });
              return { type, data: page.data, hasMore: page.has_more };
            }),
          );
          check();
          const merged = mergeEventStreams(pages, position);
          position = merged.cursor;
          const data = merged.data.filter((event) => eventMatchesCategory(event.type, selected));
          if (data.length > 0 || !merged.hasMore || round + 1 >= MAX_ROUNDS) {
            return { data, hasMore: merged.hasMore, cursor: position };
          }
        }
      },
    [category, scope],
    {
      initialData: [],
      keepPreviousData: false,
      execute: stripe !== null,
      onError: (error) => {
        void showFailureToast(new Error(redactSecrets(parseStripeError(error, scope.environment))), {
          title: "Failed to Load Events",
        });
      },
    },
  );
};

/**
 * Events View - Displays recent Stripe events organized by category, loaded page by page.
 *
 * Features:
 * - Category filter in the dropdown (requests only that category's event types)
 * - Action Required section highlighting critical events needing attention
 * - Categorized events: Payments, Customers, Subscriptions, Payouts, Disputes, etc.
 * - Human-friendly event descriptions with technical names
 * - Event metadata and object details
 * - Quick navigation to related objects in Stripe Dashboard
 *
 * Useful for monitoring webhook activity, debugging integrations, and tracking account events.
 */
const Events = () => {
  const [category, setCategory] = useState<EventFilter>("all");
  const { isLoading, data, error, pagination, revalidate } = useEvents(category);
  const accountScope = useAccountScopeLabel();
  const { dashboardUrl } = useStripeDashboard();
  const sections = useMemo(() => groupEvents(data.map(toEventViewModel)), [data]);

  return (
    <ListContainer
      isLoading={isLoading}
      isShowingDetail={sections.length > 0}
      pagination={pagination}
      searchBarPlaceholder="Filter by type, ID or object"
      filter={{
        tooltip: "Category",
        value: category,
        onChange: (value) => setCategory(isEventFilter(value) ? value : "all"),
        sections: [
          { items: [{ title: "All Events", value: "all", icon: Icon.List }] },
          {
            title: "Categories",
            items: FILTER_ORDER.map((value) => ({
              title: EVENT_CATEGORY_FILTER_TITLES[value],
              value,
              icon: CATEGORY_ICONS[value],
            })),
          },
        ],
      }}
    >
      {!isLoading && sections.length === 0 && (
        <List.EmptyView
          icon={error ? Icon.Warning : Icon.Bell}
          title={
            error
              ? "Could Not Load Events"
              : category === "all"
                ? "No Events"
                : `No ${EVENT_CATEGORY_FILTER_TITLES[category]} Events`
          }
          description={
            error ? "Check your connection and API key, then try again." : "Stripe keeps events for 30 days."
          }
          actions={
            <ActionPanel>
              <Action title="Reload" icon={Icon.ArrowClockwise} onAction={revalidate} />
              {category !== "all" && (
                <Action title="Show All Events" icon={Icon.List} onAction={() => setCategory("all")} />
              )}
              <ProfileSwitcherActions />
            </ActionPanel>
          }
        />
      )}
      {sections.map((section, index) => (
        // The search bar dropdown is the status filter here, so the first section shows the account and environment.
        <List.Section key={section.key} title={section.title} subtitle={index === 0 ? accountScope : undefined}>
          {section.events.map((event) => (
            <List.Item
              key={event.id}
              title={event.title}
              subtitle={event.subtitle}
              keywords={[event.type, event.id, ...(event.object.id ? [event.object.id] : [])]}
              icon={{
                value: event.actionReason ? ACTION_REQUIRED_ICON : CATEGORY_ICONS[event.category],
                tooltip: event.iconTooltip,
              }}
              actions={<EventActions event={event} dashboardUrl={dashboardUrl} />}
              detail={<EventDetail event={event} />}
            />
          ))}
        </List.Section>
      ))}
    </ListContainer>
  );
};

export default withProfileContext(Events);
