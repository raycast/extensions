import { startOfToday } from "date-fns";

import { Color, Widget, getPreferenceValues } from "@raycast/api";

import { ActionsWidget } from "@/components/widgets/ActionsWidget";
import { useSales } from "@/hooks/useSales";
import { formatRoundPrice } from "@/utils/formatters";

export default function SalesChart() {
  const preferences = getPreferenceValues<Preferences.Widgets.SalesChart>();
  const { salesData, invoicesIsLoading, invoicesError, reloadInvoices } = useSales({
    today: startOfToday(),
    months: Number(preferences.months),
    amounts: preferences.amounts,
  });

  return (
    <Widget.Charts isLoading={invoicesIsLoading} actions={<ActionsWidget onReload={reloadInvoices} />}>
      {invoicesError ? (
        <Widget.EmptyState title="Couldn't load invoices" subtitle={invoicesError.message} />
      ) : (
        <Widget.EmptyState title="No sales yet" subtitle={`In the last ${preferences.months} months`} />
      )}

      {(invoicesError ? [] : salesData.slice(0, 12)).map(({ currency, months }) => (
        <Widget.Charts.Item
          key={currency}
          title={`Sales ${currency}`}
          accessories={[
            {
              text: formatRoundPrice(
                months.reduce((total, month) => total + month, 0),
                currency,
              ),
              tooltip: `Last ${preferences.months} months, ${preferences.amounts}`,
            },
          ]}
          color={Color.Green}
          points={months.map((amount) => amount / 100)}
          // A month of corrections may go below zero.
          min={Math.min(0, ...months) / 100}
        />
      ))}
    </Widget.Charts>
  );
}
