import { Action, ActionPanel, Color, Icon, Widget } from "@raycast/api";
import { withAccountCheck } from "../components/with-account-check";
import {
  emptyText,
  OpenWeekAction,
  RefreshAction,
  reloadAfter,
  shownItems,
  staleAccessories,
  WidgetActions,
} from "../components/widget-actions";
import { getObjectives, setObjectiveCompleted } from "../lib/sunsama-client";
import { todayString } from "../lib/date";
import { runWithToast } from "../lib/errors";
import { Objective } from "../lib/types";
import { WIDGET_LIMIT } from "../lib/week";
import { useAccountPromise } from "../lib/use-account-promise";

function ObjectivesWidget() {
  const { data, isLoading, error, mutate, revalidate } = useAccountPromise(
    getObjectives,
    [todayString()],
    // A background refresh has nobody to tell; the card itself shows it.
    { onError: () => undefined },
  );

  async function onToggle(objective: Objective) {
    const completed = !objective.completed;
    await runWithToast(
      {
        pending: completed ? "Completing…" : "Marking incomplete…",
        success: completed ? "Objective completed" : "Marked incomplete",
        failure: "Failed to update objective",
      },
      () =>
        reloadAfter(mutate, revalidate)(
          setObjectiveCompleted(objective.id, completed),
          {
            optimisticUpdate: (list) =>
              list?.map((o) =>
                o.id === objective.id ? { ...o, completed } : o,
              ),
          },
        ),
    );
  }

  // What's left comes first, since a narrow card leaves the last ones out.
  const objectives = [...shownItems(data, error)]
    .sort((a, b) => Number(a.completed) - Number(b.completed))
    .slice(0, WIDGET_LIMIT);

  return (
    <Widget.List
      isLoading={isLoading}
      layout="rows"
      actions={
        <ActionPanel>
          <WidgetActions error={error} refresh={revalidate} />
        </ActionPanel>
      }
    >
      <Widget.EmptyState {...emptyText(error, "No objectives this week")} />
      {objectives.map((objective) => (
        <Widget.List.Item
          key={objective.id}
          id={objective.id}
          title={objective.title}
          accessories={staleAccessories(error)}
          icon={
            objective.completed
              ? { source: Icon.CheckCircle, tintColor: Color.Green }
              : { source: Icon.BullsEye, tintColor: Color.SecondaryText }
          }
          actions={
            <ActionPanel>
              <OpenWeekAction />
              <Action
                title={
                  objective.completed
                    ? "Mark as Incomplete"
                    : "Mark as Completed"
                }
                icon={objective.completed ? Icon.Circle : Icon.Check}
                onAction={() => onToggle(objective)}
              />
              <RefreshAction refresh={revalidate} />
            </ActionPanel>
          }
        />
      ))}
    </Widget.List>
  );
}

export default withAccountCheck(ObjectivesWidget, <Widget.List isLoading />);
