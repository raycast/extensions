import { useScopedPush } from "@src/hooks/use-scoped-push";
import { Action, ActionPanel, Color, Detail, Icon, Keyboard, List, showToast, Toast } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import type Stripe from "stripe";
import { ListContainer, ProfileSwitcherActions, withProfileContext } from "@src/components";
import { useState } from "react";
import { runMutation, useConfirmMutation, useInFlightGuard } from "@src/components/mutations";
import { isSameScope, useProfileContext, useScopeRef, useStripeClient, useStripeDashboard } from "@src/hooks";
import type { StripeScope } from "@src/hooks/use-stripe-scope";
import { SHORTCUTS } from "@src/constants/keyboard-shortcuts";
import { formatAmount } from "@src/lib/money";
import { formatRecurringTotal, getCurrentPeriodEnd, getRecurringTotal } from "@src/lib/subscriptions";
import { getCancellationState, getResumeParams } from "@src/lib/subscription-cancellation";
import { planInvoiceRefund } from "@src/lib/invoice-refunds";
import { createIdempotencyKeyStore } from "@src/lib/idempotency";
import { getCustomerId, getCustomerLabel, isExpandedCustomer } from "@src/lib/customers";
import { getStripeId, humanize } from "@src/lib/mappers/shared";
import { STRIPE_PAGE_SIZE } from "@src/lib/pagination";
import { convertTimestampToDate, getSubscriptionStatusColor } from "@src/utils";
import { handleStripeError, parseStripeError } from "@src/utils/error-handling";

/** A loaded subscription and the scope (profile, environment, key) it was loaded from. */
type SubscriptionRow = { subscription: Stripe.Subscription; scope: StripeScope };

/**
 * "$25.00 / month": the list-price total of all items (unit amount × quantity), or null when it cannot be stated
 * as one number (tiered or metered prices, mixed intervals or currencies). Before discounts and tax.
 */
const formatPlanPrice = (subscription: Stripe.Subscription): string | null => {
  const total = getRecurringTotal(subscription);
  return total ? formatRecurringTotal(total) : null;
};

const getProductName = (price: Stripe.Price | undefined): string | null => {
  const product = price?.product;
  if (!product) return null;
  if (typeof product === "string") return product;
  return ("name" in product && product.name) || product.id;
};

/**
 * Subscription detail. Exported unwrapped: pushed from the list, it shares the list's profile provider.
 */
export function SubscriptionDetail({ subscription }: { subscription: Stripe.Subscription }) {
  const { dashboardUrl } = useStripeDashboard();

  const customer = subscription.customer;
  const expanded = isExpandedCustomer(customer) ? customer : null;
  const price = subscription.items.data[0]?.price;
  const product = getProductName(price);
  const cancellation = getCancellationState(subscription, getCurrentPeriodEnd(subscription));

  const markdown = `
# Subscription Details

## Customer Information
- **Email**: ${expanded?.email || "N/A"}
- **Name**: ${expanded?.name || "N/A"}
- **Customer ID**: ${getCustomerId(customer) ?? "N/A"}

## Subscription Information
- **ID**: ${subscription.id}
- **Status**: ${subscription.status}
- **Created**: ${convertTimestampToDate(subscription.created)}
- **Current Period Ends**: ${convertTimestampToDate(getCurrentPeriodEnd(subscription)) || "N/A"}

## Pricing
- **Amount**: ${formatPlanPrice(subscription) ?? "N/A"}
${product ? `- **Product**: ${product}` : ""}

${subscription.trial_end ? `## Trial\n- **Trial Ends**: ${convertTimestampToDate(subscription.trial_end)}` : ""}

${
  cancellation.kind === "scheduled"
    ? `## Cancellation\n- **Cancels At**: ${convertTimestampToDate(cancellation.cancelAt) || "End of current period"}`
    : ""
}

${
  subscription.metadata && Object.keys(subscription.metadata).length > 0
    ? `## Metadata\n${Object.entries(subscription.metadata)
        .map(([key, value]) => `- **${key}**: ${value}`)
        .join("\n")}`
    : ""
}
`;

  return (
    <Detail
      markdown={markdown}
      actions={
        <ActionPanel>
          <Action.OpenInBrowser
            title="Open in Dashboard"
            url={`${dashboardUrl}/subscriptions/${subscription.id}`}
            shortcut={Keyboard.Shortcut.Common.Open}
          />
          <Action.CopyToClipboard
            title="Copy Subscription ID"
            content={subscription.id}
            shortcut={Keyboard.Shortcut.Common.Copy}
          />
        </ActionPanel>
      }
    />
  );
}

export interface SubscriptionListProps {
  customerId?: string;
}

/**
 * Subscriptions list with cancel (at period end or immediately), resume and refund-last-payment actions.
 * Exported unwrapped so Manage Customers can push it inside its own profile provider.
 */
export function SubscriptionList({ customerId }: SubscriptionListProps = {}) {
  const { dashboardUrl } = useStripeDashboard();
  const { activeEnvironment, activeProfile, isReadOnly } = useProfileContext();
  const stripe = useStripeClient();
  const confirmMutation = useConfirmMutation();
  const runExclusive = useInFlightGuard();
  const { push } = useScopedPush();
  // Latest scope, read after `await`s: a row loaded from another profile, environment or key is never acted on.
  const { scope, scopeRef } = useScopeRef();
  const isCurrent = (row: SubscriptionRow) => isSameScope(row.scope, scopeRef.current);
  // One key per refund (charge and amount), reused until it succeeds, so a retry after a timeout can't refund twice.
  const [refundKeys] = useState(() => createIdempotencyKeyStore("refund"));

  const {
    isLoading,
    data: rows,
    error,
    pagination,
    revalidate,
  } = useCachedPromise(
    (customerIdParam: string | undefined, scope: StripeScope) => async (options: { page: number; cursor?: string }) => {
      if (!stripe) {
        throw new Error(`Stripe ${scope.environment} API key is not configured`);
      }

      const params: Stripe.SubscriptionListParams = {
        limit: STRIPE_PAGE_SIZE,
        expand: ["data.customer"],
        status: "all",
      };
      if (customerIdParam) params.customer = customerIdParam;
      if (options.cursor) params.starting_after = options.cursor;

      const response = await stripe.subscriptions.list(params);
      return {
        data: response.data.map((subscription): SubscriptionRow => ({ subscription, scope })),
        hasMore: response.has_more,
        cursor: response.data[response.data.length - 1]?.id,
      };
    },
    [customerId, scope],
    {
      // Never show (and act on) the previous account's or environment's rows while the new scope loads.
      keepPreviousData: false,
      // Without a key, ListContainer shows the missing-key state instead.
      execute: stripe !== null,
      onError: (error) => handleStripeError(error, "load subscriptions", activeEnvironment),
    },
  );

  const describeSubscription = (subscription: Stripe.Subscription) => [
    `Customer: ${getCustomerLabel(subscription.customer)}`,
    `Plan: ${formatPlanPrice(subscription) ?? "N/A"}`,
    `Subscription: ${subscription.id}`,
  ];

  const handleCancelAtPeriodEnd = (row: SubscriptionRow) =>
    runExclusive(async () => {
      const { subscription } = row;
      if (!stripe || !isCurrent(row)) return;
      const periodEnd = convertTimestampToDate(getCurrentPeriodEnd(subscription));
      const confirmed = await confirmMutation({
        title: "Cancel at Period End?",
        details: [
          `The subscription stays active until ${periodEnd || "the end of the current period"}, then ends. No refund is made.`,
          ...describeSubscription(subscription),
        ],
        primaryActionTitle: "Cancel at Period End",
        icon: Icon.Clock,
      });
      if (!confirmed || !isCurrent(row)) return;

      const updated = await runMutation({
        progressTitle: "Scheduling cancellation",
        successTitle: `Subscription ends ${periodEnd || "at period end"}`,
        failureContext: "cancel subscription",
        environment: activeEnvironment,
        readOnly: isReadOnly,
        profileName: activeProfile?.name,
        action: () => stripe.subscriptions.update(subscription.id, { cancel_at_period_end: true }),
      });
      if (updated) revalidate();
    });

  const handleCancelImmediately = (row: SubscriptionRow) =>
    runExclusive(async () => {
      const { subscription } = row;
      if (!stripe || !isCurrent(row)) return;
      const confirmed = await confirmMutation({
        title: "Cancel Subscription Now?",
        details: [
          "The subscription ends now. This cannot be undone and no refund is made.",
          ...describeSubscription(subscription),
        ],
        primaryActionTitle: "Cancel Immediately",
        icon: Icon.XMarkCircle,
      });
      if (!confirmed || !isCurrent(row)) return;

      const canceled = await runMutation({
        progressTitle: "Canceling subscription",
        successTitle: "Subscription canceled",
        failureContext: "cancel subscription",
        environment: activeEnvironment,
        readOnly: isReadOnly,
        profileName: activeProfile?.name,
        action: () => stripe.subscriptions.cancel(subscription.id),
      });
      if (canceled) revalidate();
    });

  const handleResume = (row: SubscriptionRow) =>
    runExclusive(async () => {
      const { subscription } = row;
      if (!stripe || !isCurrent(row)) return;
      const confirmed = await confirmMutation({
        title: "Resume Subscription?",
        details: [
          "The scheduled cancellation is removed and billing continues.",
          ...describeSubscription(subscription),
        ],
        primaryActionTitle: "Resume",
        icon: Icon.Play,
      });
      if (!confirmed || !isCurrent(row)) return;

      const resumed = await runMutation({
        progressTitle: "Resuming subscription",
        successTitle: "Subscription resumed",
        failureContext: "resume subscription",
        environment: activeEnvironment,
        readOnly: isReadOnly,
        profileName: activeProfile?.name,
        action: () => stripe.subscriptions.update(subscription.id, getResumeParams(subscription)),
      });
      if (resumed) revalidate();
    });

  const handleRefundLastPayment = (row: SubscriptionRow) =>
    runExclusive(async () => {
      const { subscription } = row;
      if (!stripe || !isCurrent(row)) return;

      // Look up what would actually be refunded before asking, so the dialog states the real amount.
      const toast = await showToast({ style: Toast.Style.Animated, title: "Checking last payment…" });
      let plan: Awaited<ReturnType<typeof planInvoiceRefund>>;
      try {
        plan = await planInvoiceRefund(stripe, getStripeId(subscription.latest_invoice) || null);
      } catch (error) {
        await toast.hide();
        await handleStripeError(error, "load last payment", activeEnvironment);
        return;
      }
      if (!plan.ok) {
        toast.style = Toast.Style.Failure;
        toast.title = "Nothing to refund";
        toast.message = plan.reason;
        return;
      }
      await toast.hide();

      const customerLabel = getCustomerLabel(subscription.customer);
      const amountLabel = formatAmount(plan.amount, plan.currency);
      const confirmed = await confirmMutation({
        title: "Refund Last Payment?",
        details: [
          `Refund: ${amountLabel}`,
          plan.amount < plan.amountPaid
            ? `This payment collected ${formatAmount(plan.amountPaid, plan.currency)}; part was already refunded`
            : null,
          `Customer: ${customerLabel}`,
          `Invoice: ${plan.invoice.number || plan.invoice.id}`,
          `Charge: ${plan.chargeId}`,
        ],
        primaryActionTitle: `Refund ${amountLabel}`,
        icon: Icon.Receipt,
      });
      if (!confirmed || !isCurrent(row)) return;

      const { chargeId, amount } = plan;
      const request = [chargeId, amount, "last-payment"].join(":");
      const idempotencyKey = refundKeys.keyFor(request);
      const refund = await runMutation({
        progressTitle: "Processing refund",
        successTitle: `Refunded ${amountLabel} to ${customerLabel}`,
        failureContext: "process refund",
        environment: activeEnvironment,
        readOnly: isReadOnly,
        profileName: activeProfile?.name,
        action: () =>
          stripe.refunds.create({ charge: chargeId, amount, reason: "requested_by_customer" }, { idempotencyKey }),
      });
      if (refund) refundKeys.succeeded(request);
      // Also after a failure or timeout: Stripe may have processed the refund, so reload the refundable state.
      revalidate();
    });

  return (
    <ListContainer
      navigationTitle="Subscriptions"
      searchBarPlaceholder="Filter by email, name or ID"
      isLoading={isLoading}
      pagination={pagination}
    >
      {error && !rows?.length ? (
        <List.EmptyView
          icon={Icon.Warning}
          title="Could Not Load Subscriptions"
          description={parseStripeError(error, activeEnvironment)}
          actions={
            <ActionPanel>
              <Action title="Reload" icon={Icon.ArrowClockwise} onAction={revalidate} />
              <ProfileSwitcherActions />
            </ActionPanel>
          }
        />
      ) : (
        <List.EmptyView
          title="No Subscriptions"
          icon={Icon.Calendar}
          actions={
            <ActionPanel>
              <ProfileSwitcherActions />
            </ActionPanel>
          }
        />
      )}
      {rows?.map((row) => {
        const { subscription } = row;
        // Rows from another profile, environment or key stay read-only until the current scope has loaded, and a
        // read-only profile never shows cancel, resume or refund.
        const canManage = !isReadOnly && isSameScope(row.scope, scope);
        const customer = subscription.customer;
        const expanded = isExpandedCustomer(customer) ? customer : null;
        const cancellation = getCancellationState(subscription, getCurrentPeriodEnd(subscription));
        const keywords = [subscription.id, getCustomerId(customer), expanded?.email, expanded?.name].filter(
          (value): value is string => !!value,
        );

        return (
          <List.Item
            key={subscription.id}
            title={getCustomerLabel(customer, "Unnamed Customer")}
            subtitle={formatPlanPrice(subscription) ?? undefined}
            keywords={keywords}
            accessories={[
              ...(cancellation.kind === "scheduled"
                ? [
                    {
                      tag: { value: "Cancels", color: Color.Orange },
                      tooltip: `Cancels ${convertTimestampToDate(cancellation.cancelAt) || "at period end"}`,
                    },
                  ]
                : []),
              { date: new Date(subscription.created * 1000), tooltip: "Started" },
              {
                tag: {
                  value: humanize(subscription.status),
                  color: getSubscriptionStatusColor(subscription.status),
                },
              },
            ]}
            actions={
              <ActionPanel>
                <Action
                  title="View Details"
                  icon={Icon.Eye}
                  onAction={() => push(<SubscriptionDetail subscription={subscription} />)}
                />
                <Action.OpenInBrowser
                  title="Open in Dashboard"
                  url={`${dashboardUrl}/subscriptions/${subscription.id}`}
                  shortcut={Keyboard.Shortcut.Common.Open}
                />
                {canManage && (
                  <ActionPanel.Section title="Manage">
                    {cancellation.kind === "active" && (
                      <Action
                        title="Cancel at Period End"
                        icon={{ source: Icon.Clock, tintColor: Color.Orange }}
                        onAction={() => handleCancelAtPeriodEnd(row)}
                      />
                    )}
                    {cancellation.kind === "scheduled" && (
                      <Action
                        title="Resume Subscription"
                        icon={{ source: Icon.Play, tintColor: Color.Green }}
                        onAction={() => handleResume(row)}
                      />
                    )}
                    {cancellation.kind !== "ended" && (
                      <Action
                        title="Cancel Immediately"
                        icon={{ source: Icon.XMarkCircle, tintColor: Color.Red }}
                        style={Action.Style.Destructive}
                        shortcut={SHORTCUTS.CANCEL_SUBSCRIPTION}
                        onAction={() => handleCancelImmediately(row)}
                      />
                    )}
                    <Action
                      title="Refund Last Payment"
                      icon={{ source: Icon.Receipt, tintColor: Color.Orange }}
                      style={Action.Style.Destructive}
                      shortcut={SHORTCUTS.REFUND}
                      onAction={() => handleRefundLastPayment(row)}
                    />
                  </ActionPanel.Section>
                )}
                <ActionPanel.Section>
                  {expanded?.email && (
                    <Action.CopyToClipboard
                      title="Copy Email"
                      content={expanded.email}
                      shortcut={SHORTCUTS.COPY_EMAIL}
                    />
                  )}
                  <Action.CopyToClipboard
                    title="Copy Subscription ID"
                    content={subscription.id}
                    shortcut={Keyboard.Shortcut.Common.Copy}
                  />
                </ActionPanel.Section>
                <ProfileSwitcherActions />
              </ActionPanel>
            }
          />
        );
      })}
    </ListContainer>
  );
}

export default withProfileContext(SubscriptionList);
