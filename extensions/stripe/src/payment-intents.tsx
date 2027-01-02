import { useMemo, useState } from "react";
import type Stripe from "stripe";
import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";
import { useStripeDashboard } from "@src/hooks";
import { convertTimestampToDate } from "@src/utils";
import {
  groupPaymentIntents,
  toPaymentIntentViewModel,
  type PaymentIntentViewModel,
} from "@src/lib/mappers/payment-intents";
import { humanize } from "@src/lib/mappers/shared";
import { ListContainer, useAccountScopeLabel, ProfileSwitcherActions, withProfileContext } from "@src/components";
import { SHORTCUTS } from "@src/constants/keyboard-shortcuts";
import { useSearchableList } from "@src/components/search/use-searchable-list";
import {
  findStatusFilter,
  PAYMENT_INTENT_STATUS_FILTERS,
  paymentIntentSearchFields,
  planSearch,
} from "@src/lib/search";

const STATUS_ICONS: Record<string, { source: Icon; tintColor: Color }> = {
  succeeded: { source: Icon.CheckCircle, tintColor: Color.Green },
  processing: { source: Icon.CircleProgress, tintColor: Color.Blue },
  requires_payment_method: { source: Icon.Circle, tintColor: Color.Orange },
  requires_confirmation: { source: Icon.Clock, tintColor: Color.Yellow },
  requires_action: { source: Icon.ExclamationMark, tintColor: Color.Orange },
  requires_capture: { source: Icon.LockUnlocked, tintColor: Color.Purple },
  canceled: { source: Icon.XMarkCircle, tintColor: Color.Red },
};
const DEFAULT_ICON = { source: Icon.Circle, tintColor: Color.SecondaryText };

const getStatusIcon = (status: string) => STATUS_ICONS[status] ?? DEFAULT_ICON;

/**
 * Action panel for payment intent items.
 * Provides navigation to Stripe Dashboard and copy actions for IDs and amounts.
 */
const PaymentIntentActions = ({
  paymentIntent,
  dashboardUrl,
}: {
  paymentIntent: PaymentIntentViewModel;
  dashboardUrl: string;
}) => (
  <ActionPanel>
    <Action.OpenInBrowser
      title="Open in Dashboard"
      url={`${dashboardUrl}/payments/${paymentIntent.id}`}
      icon={Icon.Globe}
    />
    {paymentIntent.customerId && (
      <Action.OpenInBrowser
        title="View Customer"
        url={`${dashboardUrl}/customers/${paymentIntent.customerId}`}
        icon={Icon.Person}
      />
    )}
    <Action.CopyToClipboard
      title="Copy Payment Intent ID"
      content={paymentIntent.id}
      shortcut={SHORTCUTS.COPY_PRIMARY}
    />
    <Action.CopyToClipboard title="Copy Amount" content={paymentIntent.amount} shortcut={SHORTCUTS.COPY_AMOUNT} />
    {paymentIntent.customerId && (
      <Action.CopyToClipboard
        title="Copy Customer ID"
        content={paymentIntent.customerId}
        shortcut={SHORTCUTS.COPY_CUSTOMER_ID}
      />
    )}
    <ProfileSwitcherActions />
  </ActionPanel>
);

/**
 * Detailed view of a payment intent.
 * Shows status, amounts (total, received, capturable), payment method, customer, and metadata.
 */
const PaymentIntentDetail = ({ paymentIntent }: { paymentIntent: PaymentIntentViewModel }) => (
  <List.Item.Detail
    metadata={
      <List.Item.Detail.Metadata>
        <List.Item.Detail.Metadata.Label
          title="Status"
          text={paymentIntent.statusLabel}
          icon={getStatusIcon(paymentIntent.status)}
        />
        {paymentIntent.lastError && (
          <List.Item.Detail.Metadata.Label title="Last Error" text={paymentIntent.lastError} />
        )}
        {paymentIntent.description && (
          <List.Item.Detail.Metadata.Label title="Description" text={paymentIntent.description} />
        )}

        <List.Item.Detail.Metadata.Separator />

        <List.Item.Detail.Metadata.Label title="Payment Details" />
        <List.Item.Detail.Metadata.Label title="Amount" text={paymentIntent.amount} />
        {paymentIntent.receivedAmount && (
          <List.Item.Detail.Metadata.Label title="Amount Received" text={paymentIntent.receivedAmount} />
        )}
        {paymentIntent.capturableAmount && (
          <List.Item.Detail.Metadata.Label title="Amount Capturable" text={paymentIntent.capturableAmount} />
        )}
        <List.Item.Detail.Metadata.Label title="Created" text={convertTimestampToDate(paymentIntent.created)} />
        {paymentIntent.canceledAt && (
          <List.Item.Detail.Metadata.Label
            title="Canceled At"
            text={convertTimestampToDate(paymentIntent.canceledAt)}
          />
        )}

        {paymentIntent.paymentMethodId && (
          <>
            <List.Item.Detail.Metadata.Separator />
            <List.Item.Detail.Metadata.Label title="Payment Method" />
            <List.Item.Detail.Metadata.Label title="Method ID" text={paymentIntent.paymentMethodId} />
          </>
        )}

        {paymentIntent.customerId && (
          <>
            <List.Item.Detail.Metadata.Separator />
            <List.Item.Detail.Metadata.Label title="Customer" />
            <List.Item.Detail.Metadata.Label title="Customer ID" text={paymentIntent.customerId} />
          </>
        )}

        {paymentIntent.metadata.length > 0 && (
          <>
            <List.Item.Detail.Metadata.Separator />
            <List.Item.Detail.Metadata.Label title="Custom Metadata" />
            {paymentIntent.metadata.map(([key, value]) => (
              <List.Item.Detail.Metadata.Label key={key} title={humanize(key)} text={value} />
            ))}
          </>
        )}

        <List.Item.Detail.Metadata.Separator />

        <List.Item.Detail.Metadata.Label title="Identifiers" />
        <List.Item.Detail.Metadata.Label title="Payment Intent ID" text={paymentIntent.id} />
      </List.Item.Detail.Metadata>
    }
  />
);

/**
 * Payment Intents View - Displays Stripe payment intents organized by status, loaded page by page.
 *
 * Sections:
 * - Action Required: Intents needing user action (authentication, confirmation, etc)
 * - Processing: Intents currently being processed
 * - Completed: Successfully completed payments
 * - Canceled: Canceled payment intents
 * - Other: Intents in other states
 *
 * Useful for tracking payment lifecycle and identifying stuck payments.
 */
const PaymentIntents = () => {
  const [searchText, setSearchText] = useState("");
  const [status, setStatus] = useState<string>("all");
  const filter = findStatusFilter(PAYMENT_INTENT_STATUS_FILTERS, status);
  const plan = useMemo(
    () =>
      planSearch(searchText, { objectTypes: ["payment_intent"], statusClauses: filter.clauses, supportsLast4: false }),
    [searchText, filter],
  );
  const { isLoading, data, error, pagination, revalidate, searchError, queryNeedsSearch } =
    useSearchableList<Stripe.PaymentIntent>({
      resource: "payment_intents",
      label: "Payment Intents",
      plan,
      matchesFilter: filter.matches,
      searchFields: paymentIntentSearchFields,
      list: (stripe, params) => stripe.paymentIntents.list(params),
      search: (stripe, params) => stripe.paymentIntents.search(params),
      retrieve: (stripe, id) => stripe.paymentIntents.retrieve(id),
    });
  const accountScope = useAccountScopeLabel();
  const { dashboardUrl } = useStripeDashboard();
  const sections = useMemo(() => groupPaymentIntents(data.map(toPaymentIntentViewModel)), [data]);
  const isFiltered = searchText.trim() !== "" || status !== "all";

  return (
    <ListContainer
      isLoading={isLoading}
      isShowingDetail={sections.length > 0}
      pagination={pagination}
      searchBarPlaceholder='ID, email or "12.50 usd"'
      onSearchTextChange={setSearchText}
      throttle
      filter={{
        tooltip: "Status",
        value: filter.value,
        onChange: setStatus,
        sections: [{ items: PAYMENT_INTENT_STATUS_FILTERS.map(({ title, value }) => ({ title, value })) }],
      }}
    >
      {!isLoading && sections.length === 0 && (
        <List.EmptyView
          icon={
            error
              ? Icon.Warning
              : plan.kind === "secret"
                ? { source: Icon.Lock, tintColor: Color.Red }
                : isFiltered
                  ? Icon.MagnifyingGlass
                  : Icon.Coins
          }
          title={
            error
              ? "Could Not Load Payment Intents"
              : queryNeedsSearch
                ? "Needs Stripe Search"
                : isFiltered
                  ? "No Matching Payment Intents"
                  : "No Payment Intents"
          }
          description={`${
            error
              ? "Check your connection and API key, then try again."
              : plan.kind === "secret"
                ? "That looks like an API key or client secret. It was not sent anywhere."
                : queryNeedsSearch
                  ? `Stripe Search isn't available for this account. Search by ID, email or amount instead.${searchError ? `\n\n${searchError}` : ""}`
                  : searchError
                    ? `Search failed; only loaded payment intents were filtered. ${searchError}`
                    : isFiltered
                      ? pagination?.hasMore
                        ? "None of the loaded payment intents match. Search older ones to keep looking."
                        : "New payment intents can take a minute to appear in search."
                      : "No payment intents in this account yet."
          }\n\n${accountScope}`}
          actions={
            <ActionPanel>
              {isFiltered && pagination?.hasMore && !error && (
                <Action title="Search Older" icon={Icon.ArrowDown} onAction={pagination.onLoadMore} />
              )}
              <Action title="Reload" icon={Icon.ArrowClockwise} onAction={revalidate} />
              <ProfileSwitcherActions />
            </ActionPanel>
          }
        />
      )}
      {sections.map((section, index) => (
        // The search bar dropdown is the status filter here, so the first section shows the account and environment.
        <List.Section key={section.group} title={section.title} subtitle={index === 0 ? accountScope : undefined}>
          {section.paymentIntents.map((paymentIntent) => (
            <List.Item
              key={paymentIntent.id}
              title={paymentIntent.title}
              subtitle={paymentIntent.subtitle}
              icon={{ value: getStatusIcon(paymentIntent.status), tooltip: paymentIntent.statusLabel }}
              actions={<PaymentIntentActions paymentIntent={paymentIntent} dashboardUrl={dashboardUrl} />}
              detail={<PaymentIntentDetail paymentIntent={paymentIntent} />}
            />
          ))}
        </List.Section>
      ))}
    </ListContainer>
  );
};

export default withProfileContext(PaymentIntents);
