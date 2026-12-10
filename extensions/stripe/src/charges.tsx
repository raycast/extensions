import { useMemo } from "react";
import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";
import { useStripeDashboard, useProfileContext } from "@src/hooks";
import { useStripeList } from "@src/hooks/use-stripe-api";
import { STRIPE_ENDPOINTS } from "@src/enums";
import { convertTimestampToDate } from "@src/utils";
import { groupCharges, toChargeViewModel, type ChargeKind, type ChargeViewModel } from "@src/lib/mappers/charges";
import { ListContainer, withProfileContext, ProfileSwitcherActions } from "@src/components";
import { SHORTCUTS } from "@src/constants/keyboard-shortcuts";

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
    {charge.paymentIntentId && (
      <Action.OpenInBrowser
        title="View in Stripe Dashboard"
        url={`${dashboardUrl}/payments/${charge.paymentIntentId}`}
        icon={Icon.Globe}
      />
    )}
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
            icon={charge.succeeded ? Icon.CheckCircle : Icon.XMarkCircle}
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
 * Organizes charges into sections:
 * - Disputed: Charges currently under dispute
 * - Failed: Charges that failed to process
 * - Successful: Completed charges
 * - Other: Charges in other states (pending, etc)
 *
 * Each charge shows payment details, customer info, and refund status.
 */
const Charges = () => {
  const { isLoading, data, error, pagination, revalidate } = useStripeList(
    STRIPE_ENDPOINTS.CHARGES,
    "Charges",
    (stripe, params) => stripe.charges.list(params),
  );
  const { dashboardUrl } = useStripeDashboard();
  const { activeProfile, activeEnvironment } = useProfileContext();
  const sections = useMemo(() => groupCharges(data.map(toChargeViewModel)), [data]);

  const profileLabel = activeProfile?.name ? ` - ${activeProfile.name}` : "";
  const envLabel = activeEnvironment === "test" ? " (Test)" : " (Live)";

  return (
    <ListContainer
      isLoading={isLoading}
      isShowingDetail={sections.length > 0}
      pagination={pagination}
      navigationTitle={`Charges${profileLabel}${envLabel}`}
      searchBarPlaceholder="Search charges..."
    >
      {!isLoading && sections.length === 0 && (
        <List.EmptyView
          icon={error ? Icon.Warning : Icon.CreditCard}
          title={error ? "Could Not Load Charges" : "No Charges"}
          description={error ? "Check your connection and API key, then try again." : "No charges in this account yet."}
          actions={
            <ActionPanel>
              <Action title="Reload" icon={Icon.ArrowClockwise} onAction={revalidate} />
              <ProfileSwitcherActions />
            </ActionPanel>
          }
        />
      )}
      {sections.map((section) => (
        <List.Section key={section.group} title={section.title}>
          {section.charges.map((charge) => (
            <List.Item
              key={charge.id}
              title={charge.title}
              subtitle={charge.subtitle}
              icon={KIND_ICONS[charge.kind]}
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
