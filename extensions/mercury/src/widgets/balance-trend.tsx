import { Color, Icon, Widget } from "@raycast/api";
import { TOTAL } from "../included";
import { percentChange, totalSeries } from "../trend";
import { shownBalance, useWidgetData, WidgetActions, WidgetEmptyState } from "../widget-data";

/** The last 30 days of the total, or of the account chosen in the action panel. */
export default function BalanceTrend() {
  const widget = useWidgetData({ selectionKey: "widget-trend-account", withHistory: true });
  const shown = shownBalance(widget);
  const series = shown && totalSeries(shown.accounts, widget.closings);
  const change = series && percentChange(series);
  const color = change === undefined || change === 0 ? Color.SecondaryText : change > 0 ? Color.Green : Color.Red;
  const note = widget.staleNote(widget.selected);

  return (
    <Widget.Charts
      isLoading={widget.isLoading}
      actions={<WidgetActions widget={widget} shown={shown} account={widget.selected} canChoose />}
    >
      <WidgetEmptyState widget={widget} />
      {shown && (
        <Widget.Charts.Item
          // The total needs no name, and on a narrow card it would only crowd the amount.
          title={shown.id === TOTAL ? "" : shown.title}
          color={color}
          points={series ?? []}
          accessories={[
            { text: widget.money(shown.balance, shown.id), icon: note ? Icon.Clock : undefined, tooltip: note },
            ...(change !== undefined && !widget.isHidden(shown.id)
              ? [
                  {
                    text: { value: `${change < 0 ? "−" : "+"}${Math.abs(change).toFixed(1)}%`, color },
                    tooltip: "Change over 30 days, including deposits and withdrawals",
                  },
                ]
              : []),
            ...(!series && !widget.isLoading
              ? [{ icon: Icon.Warning, tooltip: "Couldn't load the last 30 days" }]
              : []),
          ]}
        />
      )}
    </Widget.Charts>
  );
}
