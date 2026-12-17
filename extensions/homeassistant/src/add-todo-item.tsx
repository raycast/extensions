import { useWidgetDomainStates } from "@components/widget/utils";
import { ha } from "@lib/common";
import { getFriendlyName } from "@lib/utils";
import { Action, ActionPanel, Form, Icon, LaunchProps, popToRoot, showToast, Toast } from "@raycast/api";
import { useState } from "react";

/** TodoListEntityFeature.CREATE_TODO_ITEM */
const FEATURE_CREATE_ITEM = 1;

export default function AddTodoItemCommand(props: LaunchProps<{ launchContext?: { entityId?: string } }>) {
  const { states, isLoading } = useWidgetDomainStates("todo");
  const lists = states
    ?.filter((s) => s.entity_id.startsWith("todo.") && s.attributes.supported_features & FEATURE_CREATE_ITEM)
    .sort((a, b) => getFriendlyName(a).localeCompare(getFriendlyName(b)));
  const [chosen, setChosen] = useState(props.launchContext?.entityId);
  const entityID = lists?.some((s) => s.entity_id === chosen) ? chosen : lists?.[0]?.entity_id;

  async function add({ title }: { title: string }) {
    const item = title.trim();
    if (!entityID || !item) {
      await showToast({ style: Toast.Style.Failure, title: entityID ? "Enter a title" : "No to-do list found" });
      return;
    }
    // a failed call shows its error and leaves the form as it is
    if (await ha.callService("todo", "add_item", { entity_id: entityID, item })) {
      await showToast({ style: Toast.Style.Success, title: "Item added", message: item });
      await popToRoot();
    }
  }

  return (
    <Form
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Add Item" icon={Icon.Plus} onSubmit={add} />
        </ActionPanel>
      }
    >
      <Form.TextField id="title" title="Title" autoFocus />
      <Form.Dropdown id="list" title="To-Do List" value={entityID ?? ""} onChange={setChosen}>
        {lists?.map((s) => (
          <Form.Dropdown.Item key={s.entity_id} value={s.entity_id} title={getFriendlyName(s)} />
        ))}
      </Form.Dropdown>
    </Form>
  );
}
