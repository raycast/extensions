import { useMemo } from "react";
import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";
import { useStripeDashboard } from "@src/hooks";
import { useStripeList } from "@src/hooks/use-stripe-api";
import { convertTimestampToDate } from "@src/utils";
import { STRIPE_ENDPOINTS } from "@src/enums";
import { groupEvents, toEventViewModel, type EventCategory, type EventViewModel } from "@src/lib/mappers/events";
import { humanize } from "@src/lib/mappers/shared";
import { ListContainer, withProfileContext } from "@src/components";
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
    <Action.OpenInBrowser
      title="View in Stripe Dashboard"
      url={`${dashboardUrl}/events/${event.id}`}
      icon={Icon.Globe}
    />
    <Action.CopyToClipboard title="Copy Event ID" content={event.id} shortcut={SHORTCUTS.COPY_PRIMARY} />
    <Action.CopyToClipboard title="Copy Event Type" content={event.type} shortcut={SHORTCUTS.COPY_TYPE} />
    {event.object.id && (
      <Action.CopyToClipboard title="Copy Object ID" content={event.object.id} shortcut={SHORTCUTS.COPY_OBJECT_ID} />
    )}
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
const Events = () => {
  const { isLoading, data, error, pagination, revalidate } = useStripeList(
    STRIPE_ENDPOINTS.EVENTS,
    "Events",
    (stripe, params) => stripe.events.list(params),
  );
  const { dashboardUrl } = useStripeDashboard();
  const sections = useMemo(() => groupEvents(data.map(toEventViewModel)), [data]);

  return (
    <ListContainer isLoading={isLoading} isShowingDetail={sections.length > 0} pagination={pagination}>
      {!isLoading && sections.length === 0 && (
        <List.EmptyView
          icon={error ? Icon.Warning : Icon.Bell}
          title={error ? "Could Not Load Events" : "No Events"}
          description={
            error ? "Check your connection and API key, then try again." : "Stripe keeps events for 30 days."
          }
          actions={
            <ActionPanel>
              <Action title="Reload" icon={Icon.ArrowClockwise} onAction={revalidate} />
            </ActionPanel>
          }
        />
      )}
      {sections.map((section) => (
        <List.Section key={section.key} title={section.title}>
          {section.events.map((event) => (
            <List.Item
              key={event.id}
              title={event.title}
              subtitle={event.subtitle}
              icon={event.actionReason ? ACTION_REQUIRED_ICON : CATEGORY_ICONS[event.category]}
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
