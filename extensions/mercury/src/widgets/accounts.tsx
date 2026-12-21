import { Icon, Widget } from "@raycast/api";
import { accountTitle, loginIcon, useWidgetData, WidgetActions, WidgetEmptyState } from "../widget-data";

/** Raycast shows at most 12 items, over pages of three or more. */
const MAX_ITEMS = 12;

/** Every included account with its balance, in the same order as Manage Accounts and the menu bar. */
export default function Accounts() {
  const widget = useWidgetData();
  const all = widget.accounts.length > 0 ? { id: "all", title: "All Accounts" } : undefined;

  return (
    <Widget.List
      layout={Widget.List.Layout.Rows}
      isLoading={widget.isLoading}
      actions={<WidgetActions widget={widget} shown={all} canHideEach />}
    >
      <WidgetEmptyState widget={widget} />
      {widget.accounts.slice(0, MAX_ITEMS).map((account) => {
        const note = widget.staleNote(account);
        const title = accountTitle(account, widget.states);
        return (
          <Widget.List.Item
            key={account.id}
            id={account.id}
            title={title}
            icon={loginIcon(account, widget.states)}
            accessories={[
              {
                text: widget.money(account.balance, account.id),
                icon: note ? Icon.Clock : undefined,
                tooltip: note,
              },
            ]}
            actions={
              <WidgetActions
                widget={widget}
                shown={{ id: account.id, balance: account.balance, title }}
                account={account}
                canHideEach
              />
            }
          />
        );
      })}
    </Widget.List>
  );
}
