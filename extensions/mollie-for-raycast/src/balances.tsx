import { Action, ActionPanel, Color, Icon, List, showToast, Toast, Keyboard } from "@raycast/api";
import { showFailureToast, useCachedPromise } from "@raycast/utils";
import { paymentRows, saveCsv } from "./export";
import { formatAmount, formatDate } from "./format";
import { LoadError } from "./load-error";
import { Amount, Balance, list, listAll, mollie, Payment, useList, withFound, withMollie } from "./mollie";
import { PaymentsList } from "./payments-list";

type Line = { description: string; count?: number; amountNet?: Amount; amountVat?: Amount | null; amountGross: Amount };
export interface Settlement {
  id: string;
  reference: string | null;
  status: "open" | "pending" | "processing" | "processing-at-bank" | "paidout" | "failed";
  amount: Amount;
  createdAt: string;
  settledAt: string | null;
  periods?: Record<string, Record<string, { revenue?: Line[]; costs?: Line[] }>>;
}

const SETTLEMENT_STATUS: Record<Settlement["status"], { value: string; color: Color }> = {
  open: { value: "Collecting", color: Color.Blue },
  pending: { value: "Queued", color: Color.Orange },
  processing: { value: "Processing", color: Color.Orange },
  "processing-at-bank": { value: "At bank", color: Color.Orange },
  paidout: { value: "Paid out", color: Color.Green },
  failed: { value: "Failed", color: Color.Red },
};

const FREQUENCY: Record<string, string> = {
  "every-day": "Every day",
  daily: "Every day",
  "every-monday": "Mondays",
  "every-tuesday": "Tuesdays",
  "every-wednesday": "Wednesdays",
  "every-thursday": "Thursdays",
  "every-friday": "Fridays",
  monthly: "Monthly",
  "revenue-day": "Revenue day",
  never: "Off",
};

const status = (settlement: Settlement) =>
  SETTLEMENT_STATUS[settlement.status] ?? { value: settlement.status, color: Color.SecondaryText };

function monthName(year: string, month: string) {
  return new Date(Number(year), Number(month) - 1).toLocaleDateString("en-GB", { month: "long", year: "numeric" });
}

/** Where a payout's money came from and what Mollie kept, per month. */
function SettlementDetail({ settlement }: { settlement: Settlement }) {
  const { Label, Separator } = List.Item.Detail.Metadata;
  const line = (l: Line, sign: number, key: string) => (
    <Label
      key={key}
      title={l.description}
      text={formatAmount(sign * Number(l.amountGross.value), l.amountGross.currency)}
    />
  );
  return (
    <List.Item.Detail
      metadata={
        <List.Item.Detail.Metadata>
          <Label title="Amount" text={formatAmount(settlement.amount)} />
          {settlement.status !== "paidout" && <Label title="Status" text={status(settlement).value} />}
          {settlement.settledAt && <Label title="Paid out" text={formatDate(settlement.settledAt, true)} />}
          {settlement.reference && <Label title="Bank reference" text={settlement.reference} />}
          {Object.entries(settlement.periods ?? {}).flatMap(([year, months]) =>
            Object.entries(months).flatMap(([month, period]) => [
              <Separator key={`${year}${month}-sep`} />,
              <Label key={`${year}${month}`} title={monthName(year, month)} />,
              ...(period.revenue ?? []).map((l, i) => line(l, 1, `${year}${month}r${i}`)),
              ...(period.costs ?? []).map((l, i) => line(l, -1, `${year}${month}c${i}`)),
            ]),
          )}
        </List.Item.Detail.Metadata>
      }
    />
  );
}

/** Mollie's exact value with its sign flipped for costs, without rounding its four decimals. */
function signed(value: string, sign: 1 | -1) {
  if (sign === 1 || Number(value) === 0) return value;
  return value.startsWith("-") ? value.slice(1) : `-${value}`;
}

/** Two files for the books: every payment in the payout, and its revenue and costs per month with VAT. */
async function exportSettlement(settlement: Settlement) {
  const toast = await showToast(Toast.Style.Animated, "Exporting payout…");
  try {
    const payments = await listAll<Payment>(`/settlements/${settlement.id}/payments`);
    if (payments.partial) throw new Error("This payout has more than 10,000 payments, too many to export here");
    const breakdown = [["Month", "Type", "Description", "Count", "Net", "VAT", "Gross", "Currency"]];
    for (const [year, months] of Object.entries(settlement.periods ?? {}))
      for (const [month, period] of Object.entries(months))
        for (const [type, lines, sign] of [
          ["Revenue", period.revenue, 1],
          ["Cost", period.costs, -1],
        ] as const)
          for (const l of lines ?? [])
            breakdown.push([
              `${year}-${month.padStart(2, "0")}`,
              type,
              l.description,
              String(l.count ?? ""),
              l.amountNet ? signed(l.amountNet.value, sign) : "",
              l.amountVat ? signed(l.amountVat.value, sign) : "",
              signed(l.amountGross.value, sign),
              l.amountGross.currency,
            ]);
    const name = `mollie-payout-${(settlement.settledAt ?? settlement.createdAt).slice(0, 10)}-${settlement.reference ?? settlement.id}`;
    toast.hide();
    await saveCsv([
      { name: `${name}-summary`, rows: breakdown },
      { name: `${name}-payments`, rows: paymentRows(payments) },
    ]);
  } catch (error) {
    showFailureToast(error, { title: "Couldn't export payout" });
  }
}

/** `found`: a payout to select, shown even when it is older than the loaded pages. */
export function BalancesList({ found }: { found?: Settlement }) {
  const {
    data,
    isLoading: loadingBalances,
    error: balancesError,
    revalidate: reloadBalances,
  } = useCachedPromise(async () => {
    const [{ items: balances }, open] = await Promise.all([
      list<Balance>("/balances"),
      mollie<Settlement>("/settlements/open").catch(() => undefined), // 404 when nothing is collecting
    ]);
    return { balances, open };
  });
  const fetched = useList<Settlement>("/settlements");
  const { isLoading, pagination } = fetched;
  const payouts = withFound(fetched.data ?? [], found).filter((s) => s.status !== "open");
  const error = balancesError ?? fetched.error;
  const retry = () => {
    reloadBalances();
    fetched.revalidate();
  };

  return (
    <List
      isLoading={isLoading || loadingBalances}
      pagination={pagination}
      isShowingDetail
      selectedItemId={found?.id}
      searchBarPlaceholder="Search payouts"
    >
      {error && !data && !payouts.length && <LoadError error={error} onRetry={retry} />}
      <List.Section title="Balance">
        {data?.balances
          .filter((balance) => balance.status === "active")
          .map((balance) => (
            <List.Item
              key={balance.id}
              title={balance.description || "Available"}
              accessories={[{ text: formatAmount(balance.availableAmount) }]}
              detail={
                <List.Item.Detail
                  metadata={
                    <List.Item.Detail.Metadata>
                      <List.Item.Detail.Metadata.Label title="Available" text={formatAmount(balance.availableAmount)} />
                      <List.Item.Detail.Metadata.Label title="Pending" text={formatAmount(balance.pendingAmount)} />
                      <List.Item.Detail.Metadata.Separator />
                      <List.Item.Detail.Metadata.Label
                        title="Payouts"
                        text={FREQUENCY[balance.transferFrequency] ?? balance.transferFrequency}
                      />
                      {balance.transferThreshold && (
                        <List.Item.Detail.Metadata.Label
                          title="Minimum payout"
                          text={formatAmount(balance.transferThreshold)}
                        />
                      )}
                      {balance.transferDestination?.bankAccount && (
                        <List.Item.Detail.Metadata.Label
                          title="To"
                          text={`${balance.transferDestination.beneficiaryName ?? ""} ${balance.transferDestination.bankAccount}`.trim()}
                        />
                      )}
                    </List.Item.Detail.Metadata>
                  }
                />
              }
              actions={
                <ActionPanel>
                  <Action.CopyToClipboard
                    title="Copy Available Amount"
                    content={formatAmount(balance.availableAmount)}
                  />
                </ActionPanel>
              }
            />
          ))}
        {data?.open && Number(data.open.amount.value) !== 0 && (
          <List.Item
            id={data.open.id}
            title="Next payout"
            accessories={[{ text: formatAmount(data.open.amount) }]}
            detail={<SettlementDetail settlement={data.open} />}
          />
        )}
      </List.Section>
      <List.Section title="Payouts">
        {payouts.map((settlement) => (
          <List.Item
            key={settlement.id}
            id={settlement.id}
            title={formatDate(settlement.settledAt ?? settlement.createdAt)}
            keywords={[settlement.reference ?? "", settlement.id]}
            accessories={[
              ...(settlement.status === "paidout" ? [] : [{ tag: status(settlement) }]),
              { text: formatAmount(settlement.amount) },
            ]}
            detail={<SettlementDetail settlement={settlement} />}
            actions={
              <ActionPanel>
                <Action.Push
                  title="View Payments"
                  icon={Icon.List}
                  target={
                    <PaymentsList
                      path={`/settlements/${settlement.id}/payments`}
                      title={`Payout ${settlement.reference ?? ""}`}
                    />
                  }
                />
                <Action
                  title="Export for Accounting"
                  icon={Icon.Download}
                  shortcut={Keyboard.Shortcut.Common.Edit}
                  onAction={() => exportSettlement(settlement)}
                />
                {settlement.reference && (
                  <Action.CopyToClipboard title="Copy Bank Reference" content={settlement.reference} />
                )}
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
    </List>
  );
}

export default withMollie(() => <BalancesList />);
