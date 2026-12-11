import { useScopedPush } from "@src/hooks/use-scoped-push";
import { Action, ActionPanel, Color, Icon, List, showToast, Toast } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import type Stripe from "stripe";
import { ProfileSwitcherActions, withProfileContext } from "@src/components";
import { buildNavigationTitle } from "@src/lib/account-switch";
import { useState } from "react";
import { RefundForm, RefundTarget, runMutation, useConfirmMutation, useInFlightGuard } from "@src/components/mutations";
import { isSameScope, useProfileContext, useScopeRef, useStripeClient, useStripeDashboard } from "@src/hooks";
import type { StripeScope } from "@src/hooks/use-stripe-scope";
import { SHORTCUTS } from "@src/constants/keyboard-shortcuts";
import { formatAmount } from "@src/lib/money";
import { getChargeRefundableAmount } from "@src/lib/refunds";
import { createIdempotencyKeyStore } from "@src/lib/idempotency";
import { getCustomerLabel } from "@src/lib/customers";
import { getStripeId } from "@src/lib/mappers/shared";
import { STRIPE_PAGE_SIZE } from "@src/lib/pagination";
import { handleStripeError, parseStripeError } from "@src/utils/error-handling";

/** A loaded charge and the scope (profile, environment, key) it was loaded from. */
type ChargeRow = { charge: Stripe.Charge; scope: StripeScope };

/**
 * Props for the CustomerPaymentsList component.
 */
export interface CustomerPaymentsListProps {
  customerId: string;
  /** Email or name shown in confirmations. Falls back to the charge's billing email or the customer id. */
  customerLabel?: string;
}

/** Row icon: the payment's state at a glance, with the words in the tooltip. */
const getStatusIcon = (charge: Stripe.Charge): { source: Icon; tintColor: Color } => {
  if (charge.refunded) return { source: Icon.ArrowCounterClockwise, tintColor: Color.SecondaryText };
  if (charge.amount_refunded > 0) return { source: Icon.ArrowCounterClockwise, tintColor: Color.Yellow };
  if (charge.status === "succeeded") return { source: Icon.CheckCircle, tintColor: Color.Green };
  if (charge.status === "failed") return { source: Icon.XMarkCircle, tintColor: Color.Red };
  return { source: Icon.Clock, tintColor: Color.Blue };
};

const getStatusTooltip = (charge: Stripe.Charge): string => {
  if (charge.refunded) return "Fully Refunded";
  if (charge.amount_refunded > 0) return "Partially Refunded";
  return charge.status.charAt(0).toUpperCase() + charge.status.slice(1);
};

/**
 * Customer Payments View - Displays payments (charges) for a specific customer.
 *
 * - Shows amount, date, description, status and refund state (partially refunded, refundable remainder)
 * - Full refund and partial refund (amount + reason form), both confirmed with amount, customer, profile
 *   and environment, and sent with an idempotency key
 * - Open in Stripe Dashboard, copy charge ID and receipt email, view receipt
 *
 * Exported unwrapped so a parent command can push it inside its own profile provider.
 */
export function CustomerPaymentsList({ customerId, customerLabel }: CustomerPaymentsListProps) {
  const { activeEnvironment, activeProfile, isReadOnly } = useProfileContext();
  const { dashboardUrl } = useStripeDashboard();
  const stripe = useStripeClient();
  const confirmMutation = useConfirmMutation();
  const runExclusive = useInFlightGuard();
  const { push } = useScopedPush();
  // Latest scope, read after `await`s: a charge loaded from another profile, environment or key is never refunded.
  const { scope, scopeRef } = useScopeRef();
  const isCurrent = (row: ChargeRow) => isSameScope(row.scope, scopeRef.current);
  // One key per full refund (charge and amount), reused until it succeeds: retrying after a timeout that Stripe did
  // process can't refund twice.
  const [idempotencyKeys] = useState(() => createIdempotencyKeyStore("refund"));

  const { isLoading, data, error, pagination, revalidate } = useCachedPromise(
    (id: string, scope: StripeScope) =>
      async ({ cursor }: { page: number; cursor?: string }) => {
        if (!stripe) {
          throw new Error(`Stripe ${scope.environment} API key is not configured`);
        }
        const charges = await stripe.charges.list({
          customer: id,
          limit: STRIPE_PAGE_SIZE,
          ...(cursor ? { starting_after: cursor } : {}),
        });
        return {
          data: charges.data.map((charge): ChargeRow => ({ charge, scope })),
          hasMore: charges.has_more,
          cursor: charges.data.at(-1)?.id,
        };
      },
    [customerId, scope],
    {
      // Never show (and act on) the previous account's or environment's charges while the new scope loads.
      keepPreviousData: false,
      execute: stripe !== null,
      onError: (error) => handleStripeError(error, "load payments", activeEnvironment),
    },
  );

  const labelFor = (charge: Stripe.Charge): string =>
    customerLabel || charge.billing_details?.email || charge.receipt_email || getCustomerLabel(charge.customer);

  /** Re-reads the charge so the refundable amount shown and sent is current, not from a cached list. */
  const loadRefundTarget = async (charge: Stripe.Charge): Promise<RefundTarget | null> => {
    if (!stripe) return null;
    try {
      const fresh = await stripe.charges.retrieve(charge.id);
      const remaining = getChargeRefundableAmount(fresh);
      if (remaining <= 0) {
        await showToast({ style: Toast.Style.Failure, title: "Already Fully Refunded" });
        revalidate();
        return null;
      }
      return { chargeId: fresh.id, remaining, currency: fresh.currency, customerLabel: labelFor(fresh) };
    } catch (error) {
      await handleStripeError(error, "load payment", activeEnvironment);
      return null;
    }
  };

  const handleFullRefund = (row: ChargeRow) =>
    runExclusive(async () => {
      const { charge } = row;
      if (!stripe || !isCurrent(row)) return;
      const target = await loadRefundTarget(charge);
      if (!target || !isCurrent(row)) return;

      const amountLabel = formatAmount(target.remaining, target.currency);
      const confirmed = await confirmMutation({
        title: "Refund Payment?",
        details: [
          `Refund: ${amountLabel}`,
          target.remaining < charge.amount
            ? `Original payment: ${formatAmount(charge.amount, charge.currency)} (part already refunded)`
            : null,
          `Customer: ${target.customerLabel}`,
          `Charge: ${target.chargeId}`,
        ],
        primaryActionTitle: `Refund ${amountLabel}`,
        icon: Icon.ArrowCounterClockwise,
      });
      if (!confirmed || !isCurrent(row)) return;

      const request = [target.chargeId, target.remaining, "full"].join(":");
      const idempotencyKey = idempotencyKeys.keyFor(request);
      const refund = await runMutation({
        progressTitle: "Processing refund",
        successTitle: `Refunded ${amountLabel} to ${target.customerLabel}`,
        failureContext: "process refund",
        environment: activeEnvironment,
        readOnly: isReadOnly,
        profileName: activeProfile?.name,
        action: () =>
          stripe.refunds.create(
            { charge: target.chargeId, amount: target.remaining, reason: "requested_by_customer" },
            { idempotencyKey },
          ),
      });
      if (refund) idempotencyKeys.succeeded(request);
      // Also after a failure or timeout: Stripe may have processed the refund, so reload what is left to refund.
      revalidate();
    });

  const handlePartialRefund = (row: ChargeRow) =>
    runExclusive(async () => {
      if (!isCurrent(row)) return;
      const target = await loadRefundTarget(row.charge);
      if (target && isCurrent(row)) push(<RefundForm target={target} onSettled={revalidate} />);
    });

  return (
    <List
      isLoading={isLoading}
      pagination={pagination}
      searchBarPlaceholder="Filter by description or ID"
      navigationTitle={buildNavigationTitle(
        `Payments · ${customerLabel || customerId}`,
        activeProfile?.name,
        activeEnvironment,
      )}
    >
      {error && !data?.length ? (
        <List.EmptyView
          icon={Icon.Warning}
          title="Could Not Load Payments"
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
          title="No Payments"
          description="This customer has no payments yet."
          actions={
            <ActionPanel>
              <ProfileSwitcherActions />
            </ActionPanel>
          }
        />
      )}
      {data?.map((row) => {
        const { charge } = row;
        // Charges from another profile, environment or key stay read-only until the current scope has loaded, and a
        // read-only profile never shows refunds.
        const refundable = getChargeRefundableAmount(charge);
        const canRefund = !isReadOnly && refundable > 0 && isSameScope(row.scope, scope);
        const isPartiallyRefunded = charge.amount_refunded > 0 && !charge.refunded;
        const paymentIntentId = getStripeId(charge.payment_intent);

        return (
          <List.Item
            key={charge.id}
            title={formatAmount(charge.amount, charge.currency)}
            subtitle={charge.description || undefined}
            icon={{ value: getStatusIcon(charge), tooltip: getStatusTooltip(charge) }}
            keywords={[charge.id, ...(charge.receipt_email ? [charge.receipt_email] : [])]}
            accessories={[
              ...(isPartiallyRefunded
                ? [
                    {
                      tag: {
                        value: `−${formatAmount(charge.amount_refunded, charge.currency)}`,
                        color: Color.Yellow,
                      },
                      tooltip: `Refunded ${formatAmount(charge.amount_refunded, charge.currency)}, ${formatAmount(refundable, charge.currency)} left to refund`,
                    },
                  ]
                : []),
              { date: new Date(charge.created * 1000), tooltip: "Payment Date" },
            ]}
            actions={
              <ActionPanel>
                <Action.OpenInBrowser
                  title="Open in Dashboard"
                  icon={Icon.Globe}
                  url={
                    paymentIntentId
                      ? `${dashboardUrl}/payments/${paymentIntentId}`
                      : `${dashboardUrl}/payments?query=${charge.id}`
                  }
                />
                {charge.receipt_url && (
                  <Action.OpenInBrowser title="View Receipt" icon={Icon.Receipt} url={charge.receipt_url} />
                )}
                <ActionPanel.Section>
                  <Action.CopyToClipboard
                    title="Copy Charge ID"
                    content={charge.id}
                    shortcut={SHORTCUTS.COPY_PRIMARY}
                  />
                  {charge.receipt_email && (
                    <Action.CopyToClipboard
                      title="Copy Receipt Email"
                      content={charge.receipt_email}
                      shortcut={SHORTCUTS.COPY_EMAIL}
                    />
                  )}
                </ActionPanel.Section>
                {canRefund && (
                  <ActionPanel.Section title="Refund">
                    <Action
                      title="Refund Payment"
                      icon={Icon.ArrowCounterClockwise}
                      style={Action.Style.Destructive}
                      onAction={() => handleFullRefund(row)}
                      shortcut={SHORTCUTS.REFUND}
                    />
                    <Action
                      title="Refund Partial Amount…"
                      icon={Icon.ArrowCounterClockwise}
                      style={Action.Style.Destructive}
                      onAction={() => handlePartialRefund(row)}
                      shortcut={SHORTCUTS.REFUND_PARTIAL}
                    />
                  </ActionPanel.Section>
                )}
                <ProfileSwitcherActions />
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}

export default withProfileContext(CustomerPaymentsList);
