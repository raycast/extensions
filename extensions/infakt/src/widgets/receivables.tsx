import { startOfToday } from "date-fns";

import { Widget } from "@raycast/api";

import { ActionsWidget } from "@/components/widgets/ActionsWidget";
import { useUnpaidInvoices } from "@/hooks/useUnpaidInvoices";
import { formatRoundPrice } from "@/utils/formatters";
import { receivables } from "@/utils/widgets";

export default function Receivables() {
  const { unpaidInvoicesData, invoicesIsLoading, invoicesError, reloadInvoices } = useUnpaidInvoices();

  const stats = receivables(unpaidInvoicesData, startOfToday()).flatMap(({ currency, total, overdue, dueSoon }) =>
    [
      { title: "To Be Paid", ...total },
      { title: "Overdue", ...overdue },
      { title: "Due in 7 Days", ...dueSoon },
    ].map((stat) => ({ ...stat, currency })),
  );

  if (stats.length === 0 && !invoicesIsLoading) {
    stats.push({ title: "To Be Paid", amount: 0, count: 0, currency: "PLN" });
  }

  return (
    <Widget.Stats isLoading={invoicesIsLoading} actions={<ActionsWidget onReload={reloadInvoices} />}>
      {invoicesError ? <Widget.EmptyState title="Couldn't load invoices" subtitle={invoicesError.message} /> : null}

      {(invoicesError ? [] : stats.slice(0, 12)).map(({ title, amount, count, currency }) => (
        <Widget.Stats.Item
          key={`${currency}-${title}`}
          title={title}
          value={formatRoundPrice(amount, currency)}
          tooltip={count === 1 ? "1 invoice" : `${count} invoices`}
        />
      ))}
    </Widget.Stats>
  );
}
