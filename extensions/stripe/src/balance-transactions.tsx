import { useMemo } from "react";
import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";
import { convertTimestampToDate } from "@src/utils";
import { useStripeDashboard } from "@src/hooks";
import { useStripeList } from "@src/hooks/use-stripe-api";
import { STRIPE_ENDPOINTS } from "@src/enums";
import { toBalanceTransactionViewModel, type BalanceTransactionViewModel } from "@src/lib/mappers/balance-transactions";
import { ListContainer, ProfileSwitcherActions, withProfileContext } from "@src/components";
import { SHORTCUTS } from "@src/constants/keyboard-shortcuts";

const TYPE_ICONS: Record<string, { source: Icon; tintColor: Color }> = {
  charge: { source: Icon.ArrowDown, tintColor: Color.Green },
  refund: { source: Icon.ArrowUp, tintColor: Color.Red },
  adjustment: { source: Icon.CircleProgress, tintColor: Color.Orange },
  payout: { source: Icon.BankNote, tintColor: Color.Blue },
  transfer: { source: Icon.ArrowRight, tintColor: Color.Purple },
  payment: { source: Icon.Coins, tintColor: Color.Green },
};
const DEFAULT_ICON = { source: Icon.Receipt, tintColor: Color.SecondaryText };

const getTypeIcon = (type: string) => TYPE_ICONS[type] ?? DEFAULT_ICON;

/**
 * Action panel for balance transaction items.
 * Provides navigation to Stripe Dashboard and copy actions for transaction and source IDs.
 */
const TransactionActions = ({
  transaction,
  dashboardUrl,
}: {
  transaction: BalanceTransactionViewModel;
  dashboardUrl: string;
}) => (
  <ActionPanel>
    <Action.OpenInBrowser
      title="Open in Dashboard"
      url={`${dashboardUrl}/balance/transactions/${transaction.id}`}
      icon={Icon.Globe}
    />
    <Action.CopyToClipboard title="Copy Transaction ID" content={transaction.id} shortcut={SHORTCUTS.COPY_PRIMARY} />
    {transaction.sourceId && (
      <Action.CopyToClipboard
        title="Copy Source ID"
        content={transaction.sourceId}
        shortcut={SHORTCUTS.COPY_SECONDARY}
      />
    )}
    <ProfileSwitcherActions />
  </ActionPanel>
);

/**
 * Detailed view of a balance transaction.
 * Shows transaction type, status, description, financial details (amount, fee, net),
 * timing (created, available on), and identifiers (transaction ID, source ID).
 */
const TransactionDetail = ({ transaction }: { transaction: BalanceTransactionViewModel }) => (
  <List.Item.Detail
    metadata={
      <List.Item.Detail.Metadata>
        <List.Item.Detail.Metadata.Label
          title="Type"
          text={transaction.typeLabel}
          icon={getTypeIcon(transaction.type)}
        />
        <List.Item.Detail.Metadata.Label title="Status" text={transaction.statusLabel} />
        {transaction.description && (
          <List.Item.Detail.Metadata.Label title="Description" text={transaction.description} />
        )}

        <List.Item.Detail.Metadata.Separator />

        <List.Item.Detail.Metadata.Label title="Financial Details" />
        <List.Item.Detail.Metadata.Label title="Amount" text={transaction.amount} />
        <List.Item.Detail.Metadata.Label title="Fee" text={transaction.fee} />
        <List.Item.Detail.Metadata.Label title="Net" text={transaction.net} />

        <List.Item.Detail.Metadata.Separator />

        <List.Item.Detail.Metadata.Label title="Timing" />
        <List.Item.Detail.Metadata.Label title="Created" text={convertTimestampToDate(transaction.created)} />
        <List.Item.Detail.Metadata.Label title="Available On" text={convertTimestampToDate(transaction.availableOn)} />

        <List.Item.Detail.Metadata.Separator />

        <List.Item.Detail.Metadata.Label title="Identifiers" />
        <List.Item.Detail.Metadata.Label title="Transaction ID" text={transaction.id} />
        {transaction.sourceId && <List.Item.Detail.Metadata.Label title="Source ID" text={transaction.sourceId} />}
      </List.Item.Detail.Metadata>
    }
  />
);

/**
 * Balance Transactions View - Displays Stripe balance transactions, loaded page by page.
 *
 * Shows all balance transactions with detailed information:
 * - Transaction type (charge, refund, adjustment, payout, etc.)
 * - Amount, fee, and net values with +/- indicators
 * - Status and availability dates
 * - Source IDs for tracking related objects
 *
 * Useful for understanding account balance changes and reconciliation.
 */
const BalanceTransactions = () => {
  const { isLoading, data, error, pagination, revalidate } = useStripeList(
    STRIPE_ENDPOINTS.BALANCE_TRANSACTIONS,
    "Balance Transactions",
    (stripe, params) => stripe.balanceTransactions.list(params),
  );
  const { dashboardUrl } = useStripeDashboard();
  const transactions = useMemo(() => data.map(toBalanceTransactionViewModel), [data]);

  return (
    <ListContainer
      isLoading={isLoading}
      isShowingDetail={transactions.length > 0}
      pagination={pagination}
      searchBarPlaceholder="Filter by description or type"
    >
      {!isLoading && transactions.length === 0 && (
        <List.EmptyView
          icon={error ? Icon.Warning : Icon.Receipt}
          title={error ? "Could Not Load Balance Transactions" : "No Balance Transactions"}
          description={
            error
              ? "Check your connection and API key, then try again."
              : "No balance transactions in this account yet."
          }
          actions={
            <ActionPanel>
              <Action title="Reload" icon={Icon.ArrowClockwise} onAction={revalidate} />
              <ProfileSwitcherActions />
            </ActionPanel>
          }
        />
      )}
      <List.Section title="Transactions">
        {transactions.map((transaction) => (
          <List.Item
            key={transaction.id}
            title={transaction.title}
            subtitle={transaction.subtitle}
            icon={{
              value: getTypeIcon(transaction.type),
              tooltip: `${transaction.typeLabel} · ${transaction.statusLabel}`,
            }}
            keywords={[
              transaction.id,
              transaction.typeLabel,
              ...(transaction.description ? [transaction.description] : []),
            ]}
            actions={<TransactionActions transaction={transaction} dashboardUrl={dashboardUrl} />}
            detail={<TransactionDetail transaction={transaction} />}
          />
        ))}
      </List.Section>
    </ListContainer>
  );
};

export default withProfileContext(BalanceTransactions);
