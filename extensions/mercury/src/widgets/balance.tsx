import { Widget } from "@raycast/api";
import { shownBalance, useWidgetData, WidgetActions, WidgetEmptyState } from "../widget-data";

/** One number: the total, or the account chosen in the action panel. */
export default function Balance() {
  const widget = useWidgetData({ selectionKey: "widget-balance-account" });
  const shown = shownBalance(widget);
  const note = widget.staleNote(widget.selected);

  return (
    <Widget.Stats
      isLoading={widget.isLoading}
      actions={<WidgetActions widget={widget} shown={shown} account={widget.selected} canChoose />}
    >
      <WidgetEmptyState widget={widget} />
      {shown && (
        <Widget.Stats.Item
          title={shown.title}
          value={widget.money(shown.balance, shown.id)}
          isStale={note !== undefined}
          tooltip={note}
        />
      )}
    </Widget.Stats>
  );
}
