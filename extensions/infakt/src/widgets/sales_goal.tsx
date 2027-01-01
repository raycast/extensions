import { getMonth, startOfToday } from "date-fns";

import { Action, Color, Icon, Widget, getPreferenceValues, openCommandPreferences } from "@raycast/api";

import { ActionsWidget } from "@/components/widgets/ActionsWidget";
import { useSales } from "@/hooks/useSales";
import { formatRoundPrice } from "@/utils/formatters";
import { goalProgress } from "@/utils/widgets";

export default function SalesGoal() {
  const { monthlyGoal, yearlyGoal, currency, amounts } = getPreferenceValues<Preferences.Widgets.SalesGoal>();
  const hasGoal = Boolean(goalProgress(0, monthlyGoal) ?? goalProgress(0, yearlyGoal));

  const today = startOfToday();
  const { salesData, invoicesIsLoading, invoicesError, reloadInvoices } = useSales({
    today,
    // Since January.
    months: getMonth(today) + 1,
    amounts,
    execute: hasGoal,
  });

  const months = salesData.find((sales) => sales.currency === currency)?.months ?? [0];
  const gauges = [
    { title: "This Month", sales: months[months.length - 1], goalText: monthlyGoal },
    { title: "This Year", sales: months.reduce((total, month) => total + month, 0), goalText: yearlyGoal },
  ].flatMap(({ title, sales, goalText }) => {
    const progress = goalProgress(sales, goalText);
    return progress ? [{ title, sales, ...progress }] : [];
  });

  return (
    <Widget.Gauges
      isLoading={hasGoal && invoicesIsLoading}
      actions={
        <ActionsWidget onReload={reloadInvoices}>
          {hasGoal ? null : <Action title="Set Goal" icon={Icon.BullsEye} onAction={openCommandPreferences} />}
        </ActionsWidget>
      }
    >
      {invoicesError ? (
        <Widget.EmptyState title="Couldn't load invoices" subtitle={invoicesError.message} />
      ) : (
        <Widget.EmptyState title="No sales goal" subtitle="Press Enter to set one" />
      )}

      {(invoicesError ? [] : gauges).map(({ title, sales, goal, fraction }) => (
        <Widget.Gauges.Item
          key={title}
          title={title}
          value={`${Math.floor(fraction * 100)}%`}
          fraction={Math.min(fraction, 1)}
          color={fraction >= 1 ? Color.Green : Color.Blue}
          tooltip={`${formatRoundPrice(sales, currency)} of ${formatRoundPrice(goal, currency)}, ${amounts}`}
        />
      ))}
    </Widget.Gauges>
  );
}
