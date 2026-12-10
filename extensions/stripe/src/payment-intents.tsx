import { useMemo } from "react";
import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";
import { useStripeDashboard } from "@src/hooks";
import { useStripeList } from "@src/hooks/use-stripe-api";
import { convertTimestampToDate } from "@src/utils";
import { STRIPE_ENDPOINTS } from "@src/enums";
import {
  groupPaymentIntents,
  toPaymentIntentViewModel,
  type PaymentIntentViewModel,
} from "@src/lib/mappers/payment-intents";
import { humanize } from "@src/lib/mappers/shared";
import { ListContainer, withProfileContext } from "@src/components";
import { SHORTCUTS } from "@src/constants/keyboard-shortcuts";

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
      title="View in Stripe Dashboard"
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
  const { isLoading, data, error, pagination, revalidate } = useStripeList(
    STRIPE_ENDPOINTS.PAYMENT_INTENTS,
    "Payment Intents",
    (stripe, params) => stripe.paymentIntents.list(params),
  );
  const { dashboardUrl } = useStripeDashboard();
  const sections = useMemo(() => groupPaymentIntents(data.map(toPaymentIntentViewModel)), [data]);

  return (
    <ListContainer isLoading={isLoading} isShowingDetail={sections.length > 0} pagination={pagination}>
      {!isLoading && sections.length === 0 && (
        <List.EmptyView
          icon={error ? Icon.Warning : Icon.Coins}
          title={error ? "Could Not Load Payment Intents" : "No Payment Intents"}
          description={
            error ? "Check your connection and API key, then try again." : "No payment intents in this account yet."
          }
          actions={
            <ActionPanel>
              <Action title="Reload" icon={Icon.ArrowClockwise} onAction={revalidate} />
            </ActionPanel>
          }
        />
      )}
      {sections.map((section) => (
        <List.Section key={section.group} title={section.title}>
          {section.paymentIntents.map((paymentIntent) => (
            <List.Item
              key={paymentIntent.id}
              title={paymentIntent.title}
              subtitle={paymentIntent.subtitle}
              icon={getStatusIcon(paymentIntent.status)}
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
