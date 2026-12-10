import { Action, ActionPanel, Form, Icon, useNavigation } from "@raycast/api";
import { useForm } from "@raycast/utils";
import { useRef, useState } from "react";
import { useStripeClient } from "@src/hooks/use-stripe-client";
import { useConfirmMutation } from "@src/components/mutations/use-confirm-mutation";
import { formatAmount, formatAmountPlain } from "@src/lib/money";
import { createIdempotencyKey } from "@src/lib/idempotency";
import {
  isRefundReason,
  parseRefundAmount,
  REFUND_REASON_LABELS,
  REFUND_REASONS,
  RefundReason,
} from "@src/lib/refunds";
import { useProfileContext } from "@src/hooks/use-profile-context";
import { runMutation } from "@src/components/mutations/run-mutation";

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
 */
export function RefundForm({ target, onRefunded }: { target: RefundTarget; onRefunded?: () => void }) {
  const stripe = useStripeClient();
  const { activeEnvironment, activeProfile, isReadOnly } = useProfileContext();
  const confirmMutation = useConfirmMutation();
  const { pop } = useNavigation();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const inFlight = useRef(false);
  const remainingLabel = formatAmount(target.remaining, target.currency);

  const { handleSubmit, itemProps } = useForm<RefundFormValues>({
    initialValues: { amount: formatAmountPlain(target.remaining, target.currency), reason: "requested_by_customer" },
    validation: {
      amount: (value) => {
        const result = parseRefundAmount(value ?? "", target.remaining, target.currency);
        return result.ok ? undefined : result.error;
      },
    },
    onSubmit: async (values) => {
      if (!stripe || inFlight.current) return;
      const parsed = parseRefundAmount(values.amount, target.remaining, target.currency);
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
      const idempotencyKey = createIdempotencyKey("refund");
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
      inFlight.current = false;
      setIsSubmitting(false);
      if (refund) {
        onRefunded?.();
        pop();
      }
    },
  });

  return (
    <Form
      isLoading={isSubmitting}
      navigationTitle="Refund Partial Amount"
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
        placeholder={formatAmountPlain(target.remaining, target.currency)}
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
