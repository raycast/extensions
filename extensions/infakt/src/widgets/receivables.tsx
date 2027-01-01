import { startOfToday } from "date-fns";

import { Widget } from "@raycast/api";

import { ActionsWidget } from "@/components/widgets/ActionsWidget";
import { useUnpaidInvoices } from "@/hooks/useUnpaidInvoices";
import { formatRoundPrice } from "@/utils/formatters";
import { receivableStats } from "@/utils/widgets";

export default function Receivables() {
  const { unpaidInvoicesData, invoicesIsLoading, invoicesError, reloadInvoices } = useUnpaidInvoices();

  const stats =
    invoicesIsLoading && unpaidInvoicesData.length === 0 ? [] : receivableStats(unpaidInvoicesData, startOfToday());

  return (
    <Widget.Stats isLoading={invoicesIsLoading} actions={<ActionsWidget onReload={reloadInvoices} />}>
      {invoicesError ? <Widget.EmptyState title="Couldn't load invoices" subtitle={invoicesError.message} /> : null}

      {(invoicesError ? [] : stats).map((stat) => (
        <Widget.Stats.Item
          key={`${stat.currency}-${stat.title}`}
          title={stat.title}
          value={"value" in stat ? stat.value : formatRoundPrice(stat.amount, stat.currency)}
          tooltip={stat.tooltip}
        />
      ))}
    </Widget.Stats>
  );
}
