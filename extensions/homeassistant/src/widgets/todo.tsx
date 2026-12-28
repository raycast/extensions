import { useEffect, useState } from "react";
import { EntityPickerSubmenu, useWidgetSelection } from "@components/widget/selection";
import { TODO_FEATURE_CREATE_ITEM, TODO_FEATURE_UPDATE_ITEM, TodoItem, useTodoItems } from "@components/widget/todo";
import { OpenInHomeAssistantAction, useWidgetDomainStates, WidgetEmptyState } from "@components/widget/utils";
import { ha } from "@lib/common";
import { getFriendlyName } from "@lib/utils";
import { Action, ActionPanel, Color, getPreferenceValues, Icon, launchCommand, LaunchType, Widget } from "@raycast/api";

function dueDate(due: string): Date {
  // a date without time means local midnight, not UTC midnight
  return new Date(due.includes("T") ? due : `${due}T00:00:00`);
}

function dueAccessories(item: TodoItem) {
  if (!item.due) {
    return undefined;
  }
  const date = dueDate(item.due);
  const startOfToday = new Date().setHours(0, 0, 0, 0);
  const isOverdue = item.due.includes("T") ? date.getTime() < Date.now() : date.getTime() < startOfToday;
  const value = date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  return [{ text: { value, color: isOverdue ? Color.Red : Color.SecondaryText } }];
}

export default function TodoWidget() {
  const [selected, setSelected] = useWidgetSelection("todo");
  const configured = selected[0] ?? getPreferenceValues<Preferences.Widgets.Todo>().entity?.trim();
  const { states, error: statesError, isLoading: isLoadingStates } = useWidgetDomainStates("todo");
  const list = states?.find((s) => (configured ? s.entity_id === configured : s.entity_id.startsWith("todo.")));
  const { items, error: itemsError, isLoading: isLoadingItems } = useTodoItems(list?.entity_id);
  const error = statesError ?? itemsError;
  const canCreate = !!(list?.attributes.supported_features & TODO_FEATURE_CREATE_ITEM);
  const canUpdate = !!(list?.attributes.supported_features & TODO_FEATURE_UPDATE_ITEM);
  // item uids are only unique within their list
  const completionKey = (uid: string) => `${list?.entity_id} ${uid}`;
  // completed items disappear right away, the update from Home Assistant can take a moment
  const [completed, setCompleted] = useState<string[]>([]);
  // forgotten once Home Assistant reports the completion, so that a reopened item shows up again,
  // and once another list is shown
  useEffect(() => {
    if (items) {
      const pending = items.filter((i) => i.status === "needs_action").map((i) => completionKey(i.uid));
      setCompleted((keys) => keys.filter((key) => pending.includes(key)));
    }
  }, [items]);
  const openItems = error
    ? []
    : (items?.filter((i) => i.status === "needs_action" && !completed.includes(completionKey(i.uid))) ?? []);
  const path = list ? `todo?entity_id=${list.entity_id}` : "todo";
  // read-only lists offer no "Add Item", the form would have to pick another list
  const addItem = canCreate && (
    <Action
      title="Add Item"
      icon={Icon.Plus}
      onAction={() =>
        launchCommand({ name: "add-todo-item", type: LaunchType.UserInitiated, context: { entityId: list?.entity_id } })
      }
    />
  );
  return (
    <Widget.List
      isLoading={isLoadingStates || isLoadingItems}
      layout={Widget.List.Layout.Rows}
      actions={
        <ActionPanel>
          {addItem}
          <OpenInHomeAssistantAction path={path} title={list ? `Open ${getFriendlyName(list)}` : undefined} />
          <EntityPickerSubmenu
            title="Choose To-Do List"
            candidates={states?.filter((s) => s.entity_id.startsWith("todo."))}
            selected={selected}
            current={list?.entity_id}
            onChange={setSelected}
          />
        </ActionPanel>
      }
    >
      <WidgetEmptyState
        error={error}
        title={list ? "Nothing to do" : "No to-do list found"}
        subtitle={list ? getFriendlyName(list) : configured}
      />
      {openItems.slice(0, 12).map((item) => (
        <Widget.List.Item
          key={item.uid}
          id={item.uid}
          title={item.summary}
          icon={Icon.Circle}
          accessories={dueAccessories(item)}
          actions={
            <ActionPanel>
              {canUpdate && (
                <Action
                  title="Complete"
                  icon={Icon.CheckCircle}
                  onAction={async () => {
                    setCompleted((keys) => [...keys, completionKey(item.uid)]);
                    const response = await ha.callService("todo", "update_item", {
                      entity_id: list?.entity_id,
                      item: item.uid,
                      status: "completed",
                    });
                    // a failed call has already shown its error
                    if (!response) {
                      setCompleted((keys) => keys.filter((key) => key !== completionKey(item.uid)));
                    }
                  }}
                />
              )}
              {addItem}
              <OpenInHomeAssistantAction path={path} />
              <Action.CopyToClipboard title="Copy Title" content={item.summary} />
            </ActionPanel>
          }
        />
      ))}
    </Widget.List>
  );
}
