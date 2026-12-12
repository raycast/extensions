import { Action, ActionPanel, Form, Icon, showToast, Toast, useNavigation } from "@raycast/api";
import { useForm } from "@raycast/utils";
import { useRef, useState } from "react";
import { useStripeClient } from "@src/hooks/use-stripe-client";
import { useConfirmMutation } from "@src/components/mutations/use-confirm-mutation";
import { formatAmount, formatAmountPlain } from "@src/lib/money";
import { createIdempotencyKeyStore } from "@src/lib/idempotency";
import {
  getChargeRefundableAmount,
  isRefundReason,
  parseRefundAmount,
  REFUND_REASON_LABELS,
  REFUND_REASONS,
  RefundReason,
} from "@src/lib/refunds";
import { useProfileContext } from "@src/hooks/use-profile-context";
import { runMutation } from "@src/components/mutations/run-mutation";
import { buildNavigationTitle } from "@src/lib/account-switch";

export type RefundTarget = {
  chargeId: string;
  /** Amount that can still be refunded, in minor units. */
  remaining: number;
  currency: string;
  customerLabel: string;
};

type RefundFormValues = {
  amount: string;
  reason: string;
};

/**
 * Partial refund form for a charge. Pushed from a list, so it shares the parent's profile provider.
 * Validates against the refundable remainder, confirms with amount, customer, profile and environment,
 * then creates the refund with an idempotency key.
 *
 * The key is reused for the same amount and reason until a refund succeeds: a retry after a timeout that Stripe did
 * process returns that refund instead of refunding twice. After a failed attempt the charge is re-read, so the
 * refundable amount the form validates against is current.
 */
export function RefundForm({
  target,
  onRefunded,
  onSettled,
}: {
  target: RefundTarget;
  /** Called after a refund succeeded, before the form closes. */
  onRefunded?: () => void;
  /** Called after every attempt, successful or not (e.g. to reload the parent list). */
  onSettled?: () => void;
}) {
  const stripe = useStripeClient();
  const { activeEnvironment, activeProfile, isReadOnly } = useProfileContext();
  const confirmMutation = useConfirmMutation();
  const { pop } = useNavigation();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const inFlight = useRef(false);
  const [idempotencyKeys] = useState(() => createIdempotencyKeyStore("refund"));
  // Starts from the amount the parent just read; re-read from Stripe after a failed attempt.
  const [remaining, setRemaining] = useState(target.remaining);
  const remainingLabel = formatAmount(remaining, target.currency);

  /** Re-reads the charge after a failed or timed-out refund: Stripe may have processed it anyway. */
  const refreshRemaining = async () => {
    if (!stripe) return;
    try {
      const fresh = await stripe.charges.retrieve(target.chargeId);
      const next = getChargeRefundableAmount(fresh);
      setRemaining(next);
      if (next < remaining) {
        await showToast({
          style: Toast.Style.Failure,
          title: next > 0 ? "Refundable Amount Changed" : "Nothing Left to Refund",
          message: `Now refundable: ${formatAmount(next, target.currency)}. Check the payment first.`,
        });
      }
    } catch {
      // Keep the amount we have; the failed refund already showed its own toast.
    }
  };

  const { handleSubmit, itemProps } = useForm<RefundFormValues>({
    initialValues: { amount: formatAmountPlain(target.remaining, target.currency), reason: "requested_by_customer" },
    validation: {
      amount: (value) => {
        const result = parseRefundAmount(value ?? "", remaining, target.currency);
        return result.ok ? undefined : result.error;
      },
    },
    onSubmit: async (values) => {
      if (!stripe || inFlight.current) return;
      const parsed = parseRefundAmount(values.amount, remaining, target.currency);
      if (!parsed.ok) return;
      const reason: RefundReason = isRefundReason(values.reason) ? values.reason : "requested_by_customer";
      const amountLabel = formatAmount(parsed.amount, target.currency);

      const confirmed = await confirmMutation({
        title: "Refund Partial Amount?",
        details: [
          `Refund: ${amountLabel} of ${remainingLabel} refundable`,
          `Customer: ${target.customerLabel}`,
          `Reason: ${REFUND_REASON_LABELS[reason]}`,
          `Charge: ${target.chargeId}`,
        ],
        primaryActionTitle: `Refund ${amountLabel}`,
        icon: Icon.ArrowCounterClockwise,
      });
      if (!confirmed) return;

      inFlight.current = true;
      setIsSubmitting(true);
      // Same charge, amount and reason as an attempt that didn't succeed: same key, so Stripe can't refund twice.
      const request = [target.chargeId, parsed.amount, reason].join(":");
      const idempotencyKey = idempotencyKeys.keyFor(request);
      const refund = await runMutation({
        progressTitle: "Processing refund",
        successTitle: `Refunded ${amountLabel} to ${target.customerLabel}`,
        failureContext: "process refund",
        environment: activeEnvironment,
        readOnly: isReadOnly,
        profileName: activeProfile?.name,
        action: () =>
          stripe.refunds.create({ charge: target.chargeId, amount: parsed.amount, reason }, { idempotencyKey }),
      });
      if (refund) {
        idempotencyKeys.succeeded(request);
        inFlight.current = false;
        setIsSubmitting(false);
        onRefunded?.();
        onSettled?.();
        pop();
        return;
      }
      await refreshRemaining();
      inFlight.current = false;
      setIsSubmitting(false);
      onSettled?.();
    },
  });

  return (
    <Form
      isLoading={isSubmitting}
      navigationTitle={buildNavigationTitle("Refund", activeProfile?.name, activeEnvironment)}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Refund" icon={Icon.ArrowCounterClockwise} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Description title="Customer" text={target.customerLabel} />
      <Form.Description title="Refundable" text={remainingLabel} />
      <Form.TextField
        title={`Amount (${target.currency.toUpperCase()})`}
        placeholder={formatAmountPlain(remaining, target.currency)}
        info={`Up to ${remainingLabel}`}
        {...itemProps.amount}
      />
      <Form.Dropdown title="Reason" {...itemProps.reason}>
        {REFUND_REASONS.map((reason) => (
          <Form.Dropdown.Item key={reason} value={reason} title={REFUND_REASON_LABELS[reason]} />
        ))}
      </Form.Dropdown>
    </Form>
  );
}
