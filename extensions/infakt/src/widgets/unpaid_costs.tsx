import { format, startOfToday } from "date-fns";

import {
  Action,
  ActionPanel,
  Color,
  Icon,
  LaunchType,
  Widget,
  confirmAlert,
  getPreferenceValues,
  launchCommand,
} from "@raycast/api";

import { ApiCost } from "@/api/cost";
import { ActionsWidget } from "@/components/widgets/ActionsWidget";
import { useUnpaidCosts } from "@/hooks/useUnpaidCosts";
import { CostObject } from "@/types/cost";
import { CostLaunchContext } from "@/types/widget";
import { costLabel, costStatus, exchangeWarning } from "@/utils/costs";
import { formatPrice } from "@/utils/formatters";
import { withToast } from "@/utils/toast";
import { dueLabel } from "@/utils/widgets";

// The most a widget can show.
const MAX_ITEMS = 12;

export default function UnpaidCosts() {
  const { show, layout } = getPreferenceValues<Preferences.Widgets.UnpaidCosts>();
  const { unpaidCostsData, costsIsLoading, costsError, costsMutate, reloadCosts } = useUnpaidCosts();

  const today = startOfToday();
  const items = unpaidCostsData
    .map((cost) => ({ cost, label: costLabel(cost), due: dueLabel({ payment_date: cost.due_date }, today) }))
    .filter(({ due }) => show !== "overdue" || due.isOverdue)
    .slice(0, MAX_ITEMS);

  async function setAsPaid(cost: CostObject) {
    const isConfirmed = await confirmAlert({
      title: "Set as Paid Today",
      message: [`${costLabel(cost)} will be marked as paid today.`, exchangeWarning(cost)].filter(Boolean).join(" "),
      icon: { source: Icon.BankNote, tintColor: Color.Green },
      primaryAction: { title: "Set as Paid" },
    });
    if (!isConfirmed) return;

    await withToast(
      {
        loading: "Setting as paid",
        success: "Successfully set as paid 🎉",
        failure: "Failed to set as paid 😥",
      },
      () => costsMutate(ApiCost.setAsPaid(cost, format(new Date(), "yyyy-MM-dd"))),
    );
  }

  return (
    <Widget.List
      isLoading={costsIsLoading}
      layout={layout}
      actions={<ActionsWidget documents="costs" onReload={reloadCosts} />}
    >
      {costsError ? (
        <Widget.EmptyState title="Couldn't load costs" subtitle={costsError.message} />
      ) : (
        <Widget.EmptyState title={show === "overdue" ? "No overdue costs" : "All costs are paid"} />
      )}

      {(costsError ? [] : items).map(({ cost, label, due }) => {
        const isPartlyPaid = costStatus(cost, "payment")?.symbol === "partial_payment";
        const tooltip = isPartlyPaid ? `${due.text}. Partially paid, the full amount is shown.` : due.text;

        return (
          <Widget.List.Item
            key={cost.uuid}
            id={cost.uuid}
            title={label}
            subtitle={cost.number && cost.number !== label ? cost.number : undefined}
            icon={{
              value: {
                source: due.isOverdue ? Icon.ExclamationMark : Icon.Clock,
                tintColor: due.isOverdue ? Color.Red : Color.Orange,
              },
              tooltip,
            }}
            accessories={
              typeof cost.gross_price === "number"
                ? [
                    {
                      text: {
                        value: formatPrice(cost.gross_price, cost.currency),
                        color: due.isOverdue ? Color.Red : undefined,
                      },
                      tooltip,
                    },
                  ]
                : []
            }
            actions={
              <ActionPanel>
                <Action
                  title="Show Cost"
                  icon={Icon.AppWindowSidebarRight}
                  onAction={() =>
                    launchCommand({
                      name: "search_costs",
                      type: LaunchType.UserInitiated,
                      context: { cost: { uuid: cost.uuid } } satisfies CostLaunchContext,
                    })
                  }
                />
                <Action title="Set as Paid Today" icon={Icon.BankNote} onAction={() => setAsPaid(cost)} />
                {cost.number ? <Action.CopyToClipboard title="Copy Document Number" content={cost.number} /> : null}
              </ActionPanel>
            }
          />
        );
      })}
    </Widget.List>
  );
}
