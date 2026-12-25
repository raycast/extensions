import { useMemo, useState } from "react";
import type Stripe from "stripe";
import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";
import { useStripeDashboard } from "@src/hooks";
import { convertTimestampToDate } from "@src/utils";
import { groupCharges, toChargeViewModel, type ChargeKind, type ChargeViewModel } from "@src/lib/mappers/charges";
import { ListContainer, useAccountScopeLabel, withProfileContext, ProfileSwitcherActions } from "@src/components";
import { SHORTCUTS } from "@src/constants/keyboard-shortcuts";
import { useSearchableList } from "@src/components/search/use-searchable-list";
import { CHARGE_STATUS_FILTERS, chargeSearchFields, findStatusFilter, planSearch } from "@src/lib/search";

const KIND_ICONS: Record<ChargeKind, { source: Icon; tintColor: Color }> = {
  refunded: { source: Icon.ArrowUp, tintColor: Color.Red },
  disputed: { source: Icon.ExclamationMark, tintColor: Color.Orange },
  succeeded: { source: Icon.CheckCircle, tintColor: Color.Green },
  failed: { source: Icon.XMarkCircle, tintColor: Color.Red },
  other: { source: Icon.Circle, tintColor: Color.SecondaryText },
};

/**
 * Action panel for charge items.
 * Provides quick access to payment intent, receipt, customer details, and copy actions.
 */
const ChargeActions = ({ charge, dashboardUrl }: { charge: ChargeViewModel; dashboardUrl: string }) => (
  <ActionPanel>
    <Action.OpenInBrowser title="Open in Dashboard" url={`${dashboardUrl}/${charge.dashboardPath}`} icon={Icon.Globe} />
    {charge.receiptUrl && <Action.OpenInBrowser title="View Receipt" url={charge.receiptUrl} icon={Icon.Receipt} />}
    {charge.customerId && (
      <Action.OpenInBrowser
        title="View Customer"
        url={`${dashboardUrl}/customers/${charge.customerId}`}
        icon={Icon.Person}
      />
    )}
    <Action.CopyToClipboard title="Copy Charge ID" content={charge.id} shortcut={SHORTCUTS.COPY_PRIMARY} />
    {charge.paymentIntentId && (
      <Action.CopyToClipboard
        title="Copy Payment Intent ID"
        content={charge.paymentIntentId}
        shortcut={SHORTCUTS.COPY_SECONDARY}
      />
    )}
    {charge.billing.email && (
      <Action.CopyToClipboard
        title="Copy Customer Email"
        content={charge.billing.email}
        shortcut={SHORTCUTS.COPY_EMAIL}
      />
    )}
    <Action.CopyToClipboard title="Copy Amount" content={charge.amount} shortcut={SHORTCUTS.COPY_AMOUNT} />
    <ProfileSwitcherActions />
  </ActionPanel>
);

/**
 * Detailed view of a charge showing payment method, billing info, and status.
 * Displays card details, refund status, disputes, and all relevant IDs.
 */
const ChargeDetail = ({ charge }: { charge: ChargeViewModel }) => {
  const { card, billing } = charge;
  return (
    <List.Item.Detail
      metadata={
        <List.Item.Detail.Metadata>
          <List.Item.Detail.Metadata.Label
            title="Status"
            text={charge.statusLabel}
            icon={
              charge.refundState === "full"
                ? KIND_ICONS.refunded
                : charge.succeeded
                  ? Icon.CheckCircle
                  : Icon.XMarkCircle
            }
          />
          {charge.disputed && (
            <List.Item.Detail.Metadata.Label
              title="Disputed"
              text="Yes"
              icon={{ source: Icon.ExclamationMark, tintColor: Color.Orange }}
            />
          )}
          {charge.refundState !== "none" && (
            <List.Item.Detail.Metadata.Label
              title="Refund Status"
              text={charge.refundState === "full" ? "Fully Refunded" : "Partially Refunded"}
              icon={{ source: Icon.ArrowUp, tintColor: charge.refundState === "full" ? Color.Red : Color.Orange }}
            />
          )}
          {charge.description && <List.Item.Detail.Metadata.Label title="Description" text={charge.description} />}

          <List.Item.Detail.Metadata.Separator />

          <List.Item.Detail.Metadata.Label title="Payment Details" />
          <List.Item.Detail.Metadata.Label title="Amount" text={charge.amount} />
          {charge.refundedAmount && <List.Item.Detail.Metadata.Label title="Refunded" text={charge.refundedAmount} />}
          {charge.capturedAmount && <List.Item.Detail.Metadata.Label title="Captured" text={charge.capturedAmount} />}
          <List.Item.Detail.Metadata.Label title="Created" text={convertTimestampToDate(charge.created)} />

          {card && (
            <>
              <List.Item.Detail.Metadata.Separator />
              <List.Item.Detail.Metadata.Label title="Payment Method" />
              <List.Item.Detail.Metadata.Label title="Card" text={card.label} />
              {card.expires && <List.Item.Detail.Metadata.Label title="Expires" text={card.expires} />}
              {card.country && <List.Item.Detail.Metadata.Label title="Country" text={card.country} />}
            </>
          )}

          {(billing.name || billing.email || billing.address) && (
            <>
              <List.Item.Detail.Metadata.Separator />
              <List.Item.Detail.Metadata.Label title="Billing Details" />
              {billing.name && <List.Item.Detail.Metadata.Label title="Name" text={billing.name} />}
              {billing.email && <List.Item.Detail.Metadata.Label title="Email" text={billing.email} />}
              {billing.address && <List.Item.Detail.Metadata.Label title="Address" text={billing.address} />}
            </>
          )}

          <List.Item.Detail.Metadata.Separator />

          <List.Item.Detail.Metadata.Label title="Identifiers" />
          <List.Item.Detail.Metadata.Label title="Charge ID" text={charge.id} />
          {charge.paymentIntentId && (
            <List.Item.Detail.Metadata.Label title="Payment Intent ID" text={charge.paymentIntentId} />
          )}
        </List.Item.Detail.Metadata>
      }
    />
  );
};

/**
 * Charges View - Displays recent Stripe charges, loaded page by page.
 *
 * Organizes charges into sections (Disputed, Failed, Refunded, Successful, Other). The dropdown filters by status and
 * the search bar searches with Stripe's Search API: a charge id, a customer id or email, card last 4 or postal code,
 * an amount with a currency ("12.50 usd") or raw query syntax. Other text filters the loaded charges.
 */
const Charges = () => {
  const [searchText, setSearchText] = useState("");
  const [status, setStatus] = useState<string>("all");
  const filter = findStatusFilter(CHARGE_STATUS_FILTERS, status);
  const plan = useMemo(
    () => planSearch(searchText, { objectTypes: ["charge"], statusClauses: filter.clauses, supportsLast4: true }),
    [searchText, filter],
  );
  const { isLoading, data, error, pagination, revalidate, searchError, queryNeedsSearch } =
    useSearchableList<Stripe.Charge>({
      resource: "charges",
      label: "Charges",
      plan,
      matchesFilter: filter.matches,
      searchFields: chargeSearchFields,
      list: (stripe, params) => stripe.charges.list(params),
      search: (stripe, params) => stripe.charges.search(params),
      retrieve: (stripe, id) => stripe.charges.retrieve(id),
    });
  const accountScope = useAccountScopeLabel();
  const { dashboardUrl } = useStripeDashboard();
  const sections = useMemo(() => groupCharges(data.map(toChargeViewModel)), [data]);
  const isFiltered = searchText.trim() !== "" || status !== "all";

  return (
    <ListContainer
      isLoading={isLoading}
      isShowingDetail={sections.length > 0}
      pagination={pagination}
      searchBarPlaceholder='ID, email, last 4 or "12.50 usd"'
      onSearchTextChange={setSearchText}
      throttle
      filter={{
        tooltip: "Status",
        value: filter.value,
        onChange: setStatus,
        sections: [{ items: CHARGE_STATUS_FILTERS.map(({ title, value }) => ({ title, value })) }],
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
                  : Icon.CreditCard
          }
          title={
            error
              ? "Could Not Load Charges"
              : queryNeedsSearch
                ? "Needs Stripe Search"
                : isFiltered
                  ? "No Matching Charges"
                  : "No Charges"
          }
          description={`${
            error
              ? "Check your connection and API key, then try again."
              : plan.kind === "secret"
                ? "That looks like an API key or client secret. It was not sent anywhere."
                : queryNeedsSearch
                  ? `Stripe Search isn't available for this account. Search by ID, email or amount instead.${searchError ? `\n\n${searchError}` : ""}`
                  : searchError
                    ? `Search failed; only loaded charges were filtered. ${searchError}`
                    : isFiltered
                      ? pagination?.hasMore
                        ? "None of the loaded charges match. Search older ones to keep looking."
                        : "New charges can take a minute to appear in search."
                      : "No charges in this account yet."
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
          {section.charges.map((charge) => (
            <List.Item
              key={charge.id}
              title={charge.title}
              subtitle={charge.subtitle}
              icon={{ value: KIND_ICONS[charge.kind], tooltip: charge.iconTooltip }}
              actions={<ChargeActions charge={charge} dashboardUrl={dashboardUrl} />}
              detail={<ChargeDetail charge={charge} />}
            />
          ))}
        </List.Section>
      ))}
    </ListContainer>
  );
};

export default withProfileContext(Charges);
