import { useMemo } from "react";
import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";
import { useStripeDashboard } from "@src/hooks";
import { useStripeApi } from "@src/hooks/use-stripe-api";
import { STRIPE_ENDPOINTS } from "@src/enums";
import { toBalanceSections, type BalanceFundsViewModel } from "@src/lib/mappers/balance";
import { ListContainer, ProfileSwitcherActions, withProfileContext } from "@src/components";
import { SHORTCUTS } from "@src/constants/keyboard-shortcuts";

/**
 * Action panel for balance items.
 * Provides actions to view balance details in Stripe Dashboard and copy values.
 */
const BalanceActions = ({ funds, dashboardUrl }: { funds: BalanceFundsViewModel; dashboardUrl: string }) => (
  <ActionPanel>
    <Action.OpenInBrowser
      title="Open in Stripe Dashboard"
      url={`${dashboardUrl}/balance/overview?currency=${funds.currency}`}
      icon={Icon.Globe}
    />
    <Action.OpenInBrowser
      title="View Transactions"
      url={`${dashboardUrl}/balance/transactions?currency=${funds.currency}`}
      icon={Icon.List}
    />
    <Action.CopyToClipboard title="Copy Amount" content={funds.amount} shortcut={SHORTCUTS.COPY_PRIMARY} />
    <Action.CopyToClipboard title="Copy Currency" content={funds.currencyLabel} shortcut={SHORTCUTS.COPY_SECONDARY} />
    <ProfileSwitcherActions />
  </ActionPanel>
);

/**
 * Detail view showing breakdown of balance by source types (card, bank transfer, etc).
 */
const BalanceDetail = ({ funds }: { funds: BalanceFundsViewModel }) => (
  <List.Item.Detail
    metadata={
      <List.Item.Detail.Metadata>
        <List.Item.Detail.Metadata.Label title="Source Types" />
        <List.Item.Detail.Metadata.Separator />
        {funds.sourceTypes.map(({ label, amount }) => (
          <List.Item.Detail.Metadata.Label key={label} title={label} text={amount} />
        ))}
      </List.Item.Detail.Metadata>
    }
  />
);

/**
 * Balance View - Displays Stripe account balance across currencies.
 *
 * Shows three categories of balance:
 * - Available: Funds available for payout
 * - Incoming: Funds not yet available (Stripe's `pending` balance, "Incoming" in the Dashboard)
 * - Connect Reserved: Funds held in reserve for Stripe Connect accounts
 *
 * Each balance can be expanded to show breakdown by source type (card, bank, etc).
 */
const Balance = () => {
  const { isLoading, data, error, revalidate } = useStripeApi(STRIPE_ENDPOINTS.BALANCE, "Balance", (stripe) =>
    stripe.balance.retrieve(),
  );
  const { dashboardUrl } = useStripeDashboard();
  const sections = useMemo(() => (data ? toBalanceSections(data) : []), [data]);

  return (
    <ListContainer isLoading={isLoading} isShowingDetail={sections.length > 0}>
      {!isLoading && sections.length === 0 && (
        <List.EmptyView
          icon={error ? Icon.Warning : Icon.BankNote}
          title={error ? "Could Not Load Balance" : "No Balance"}
          description={
            error ? "Check your connection and API key, then try again." : "This account has no balance yet."
          }
          actions={
            <ActionPanel>
              <Action title="Reload" icon={Icon.ArrowClockwise} onAction={revalidate} />
              <ProfileSwitcherActions />
            </ActionPanel>
          }
        />
      )}
      {sections.map((section) => (
        <List.Section key={section.kind} title={section.title}>
          {section.funds.map((funds) => (
            <List.Item
              key={funds.key}
              title={funds.amount}
              icon={{ source: Icon.BankNote, tintColor: Color.Green }}
              actions={<BalanceActions funds={funds} dashboardUrl={dashboardUrl} />}
              detail={funds.sourceTypes.length > 0 ? <BalanceDetail funds={funds} /> : undefined}
            />
          ))}
        </List.Section>
      ))}
    </ListContainer>
  );
};

export default withProfileContext(Balance);
