import {
  Action,
  ActionPanel,
  Color,
  Detail,
  Icon,
  Keyboard,
  List,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import type Stripe from "stripe";
import { ListContainer, withProfileContext } from "@src/components";
import { runMutation, useConfirmMutation } from "@src/components/mutations";
import { useProfileContext, useStripeClient, useStripeDashboard } from "@src/hooks";
import { SHORTCUTS } from "@src/constants/keyboard-shortcuts";
import { formatAmount } from "@src/lib/money";
import { getCurrentPeriodEnd } from "@src/lib/subscriptions";
import { getCancellationState, getResumeParams } from "@src/lib/subscription-cancellation";
import { planInvoiceRefund } from "@src/lib/invoice-refunds";
import { createIdempotencyKey } from "@src/lib/idempotency";
import { getCustomerId, getCustomerLabel, isExpandedCustomer } from "@src/lib/customers";
import { convertTimestampToDate, getSubscriptionStatusColor } from "@src/utils";
import { handleStripeError } from "@src/utils/error-handling";

/** Cache key part: cached data is keyed by profile and environment so accounts never mix. */
type CacheScope = { profileId?: string; environment: string };

const RESULTS_LIMIT = 10;

const getLatestInvoiceId = (subscription: Stripe.Subscription): string | null => {
  const invoice = subscription.latest_invoice;
  if (!invoice) return null;
  return typeof invoice === "string" ? invoice : invoice.id;
};

/** "$12.50 / month" from the first item's price, or null when the price has no unit amount. */
const formatPlanPrice = (subscription: Stripe.Subscription): string | null => {
  const price = subscription.items.data[0]?.price;
  if (price?.unit_amount == null) return null;
  const interval = price.recurring?.interval;
  return `${formatAmount(price.unit_amount, price.currency)}${interval ? ` / ${interval}` : ""}`;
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
            title="View in Stripe Dashboard"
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
  const { activeProfile, activeEnvironment } = useProfileContext();
  const stripe = useStripeClient();
  const confirmMutation = useConfirmMutation();
  const { push } = useNavigation();

  const {
    isLoading,
    data: allSubscriptions,
    pagination,
    revalidate,
  } = useCachedPromise(
    (customerIdParam: string | undefined, scope: CacheScope) => async (options: { page: number; cursor?: string }) => {
      if (!stripe) {
        throw new Error(`Stripe ${scope.environment} API key is not configured`);
      }

      const params: Stripe.SubscriptionListParams = {
        limit: RESULTS_LIMIT,
        expand: ["data.customer"],
        status: "all",
      };
      if (customerIdParam) params.customer = customerIdParam;
      if (options.cursor) params.starting_after = options.cursor;

      const response = await stripe.subscriptions.list(params);
      return {
        data: response.data,
        hasMore: response.has_more,
        cursor: response.data[response.data.length - 1]?.id,
      };
    },
    [customerId, { profileId: activeProfile?.id, environment: activeEnvironment }],
    {
      keepPreviousData: true,
      onError: (error) => handleStripeError(error, "load subscriptions", activeEnvironment),
    },
  );

  const describeSubscription = (subscription: Stripe.Subscription) => [
    `Customer: ${getCustomerLabel(subscription.customer)}`,
    `Plan: ${formatPlanPrice(subscription) ?? "N/A"}`,
    `Subscription: ${subscription.id}`,
  ];

  const handleCancelAtPeriodEnd = async (subscription: Stripe.Subscription) => {
    if (!stripe) return;
    const periodEnd = convertTimestampToDate(getCurrentPeriodEnd(subscription));
    const confirmed = await confirmMutation({
      title: "Cancel Subscription at Period End?",
      details: [
        `The subscription stays active until ${periodEnd || "the end of the current period"}, then ends. No refund is made.`,
        ...describeSubscription(subscription),
      ],
      primaryActionTitle: "Cancel at Period End",
      icon: Icon.Clock,
    });
    if (!confirmed) return;

    const updated = await runMutation({
      progressTitle: "Scheduling cancellation",
      successTitle: `Subscription ends ${periodEnd || "at period end"}`,
      failureContext: "cancel subscription",
      environment: activeEnvironment,
      action: () => stripe.subscriptions.update(subscription.id, { cancel_at_period_end: true }),
    });
    if (updated) revalidate();
  };

  const handleCancelImmediately = async (subscription: Stripe.Subscription) => {
    if (!stripe) return;
    const confirmed = await confirmMutation({
      title: "Cancel Subscription Immediately?",
      details: [
        "The subscription ends now. This cannot be undone and no refund is made.",
        ...describeSubscription(subscription),
      ],
      primaryActionTitle: "Cancel Immediately",
      icon: Icon.XMarkCircle,
    });
    if (!confirmed) return;

    const cancelled = await runMutation({
      progressTitle: "Cancelling subscription",
      successTitle: "Subscription cancelled",
      failureContext: "cancel subscription",
      environment: activeEnvironment,
      action: () => stripe.subscriptions.cancel(subscription.id),
    });
    if (cancelled) revalidate();
  };

  const handleResume = async (subscription: Stripe.Subscription) => {
    if (!stripe) return;
    const confirmed = await confirmMutation({
      title: "Resume Subscription?",
      details: ["The scheduled cancellation is removed and billing continues.", ...describeSubscription(subscription)],
      primaryActionTitle: "Resume Subscription",
      icon: Icon.Play,
    });
    if (!confirmed) return;

    const resumed = await runMutation({
      progressTitle: "Resuming subscription",
      successTitle: "Subscription resumed",
      failureContext: "resume subscription",
      environment: activeEnvironment,
      action: () => stripe.subscriptions.update(subscription.id, getResumeParams(subscription)),
    });
    if (resumed) revalidate();
  };

  const handleRefundLastPayment = async (subscription: Stripe.Subscription) => {
    if (!stripe) return;

    // Look up what would actually be refunded before asking, so the dialog states the real amount.
    const toast = await showToast({ style: Toast.Style.Animated, title: "Checking last payment…" });
    let plan: Awaited<ReturnType<typeof planInvoiceRefund>>;
    try {
      plan = await planInvoiceRefund(stripe, getLatestInvoiceId(subscription));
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
          ? `Invoice paid ${formatAmount(plan.amountPaid, plan.currency)}; part was already refunded`
          : null,
        `Customer: ${customerLabel}`,
        `Invoice: ${plan.invoice.number || plan.invoice.id}`,
        `Charge: ${plan.chargeId}`,
      ],
      primaryActionTitle: `Refund ${amountLabel}`,
      icon: Icon.Receipt,
    });
    if (!confirmed) return;

    const idempotencyKey = createIdempotencyKey("refund");
    const { chargeId, amount } = plan;
    const refund = await runMutation({
      progressTitle: "Processing refund",
      successTitle: `Refunded ${amountLabel} to ${customerLabel}`,
      failureContext: "process refund",
      environment: activeEnvironment,
      action: () =>
        stripe.refunds.create({ charge: chargeId, amount, reason: "requested_by_customer" }, { idempotencyKey }),
    });
    if (refund) revalidate();
  };

  return (
    <ListContainer
      searchBarPlaceholder="Filter by customer email, name or subscription ID..."
      isLoading={isLoading}
      pagination={pagination}
    >
      <List.EmptyView title="No Subscriptions Found" icon={Icon.Calendar} />
      {allSubscriptions?.map((subscription: Stripe.Subscription) => {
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
                  value: subscription.status.toUpperCase(),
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
                  title="View in Stripe Dashboard"
                  url={`${dashboardUrl}/subscriptions/${subscription.id}`}
                  shortcut={Keyboard.Shortcut.Common.Open}
                />
                <ActionPanel.Section title="Manage">
                  {cancellation.kind === "active" && (
                    <Action
                      title="Cancel at Period End"
                      icon={{ source: Icon.Clock, tintColor: Color.Orange }}
                      shortcut={SHORTCUTS.DELETE}
                      onAction={() => handleCancelAtPeriodEnd(subscription)}
                    />
                  )}
                  {cancellation.kind === "scheduled" && (
                    <Action
                      title="Resume Subscription"
                      icon={{ source: Icon.Play, tintColor: Color.Green }}
                      onAction={() => handleResume(subscription)}
                    />
                  )}
                  {cancellation.kind !== "ended" && (
                    <Action
                      title="Cancel Immediately"
                      icon={{ source: Icon.XMarkCircle, tintColor: Color.Red }}
                      style={Action.Style.Destructive}
                      shortcut={Keyboard.Shortcut.Common.RemoveAll}
                      onAction={() => handleCancelImmediately(subscription)}
                    />
                  )}
                  <Action
                    title="Refund Last Payment"
                    icon={{ source: Icon.Receipt, tintColor: Color.Orange }}
                    style={Action.Style.Destructive}
                    shortcut={SHORTCUTS.REFUND}
                    onAction={() => handleRefundLastPayment(subscription)}
                  />
                </ActionPanel.Section>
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
              </ActionPanel>
            }
          />
        );
      })}
    </ListContainer>
  );
}

export default withProfileContext(SubscriptionList);
