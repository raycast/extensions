import { useWidgetDomainStates } from "@components/widget/utils";
import { ha } from "@lib/common";
import { getFriendlyName } from "@lib/utils";
import { Action, ActionPanel, Form, Icon, LaunchProps, popToRoot, showToast, Toast } from "@raycast/api";

/** TodoListEntityFeature.CREATE_TODO_ITEM */
const FEATURE_CREATE_ITEM = 1;

export default function AddTodoItemCommand(props: LaunchProps<{ launchContext?: { entityId?: string } }>) {
  const { states, isLoading } = useWidgetDomainStates("todo");
  const lists = states
    ?.filter((s) => s.entity_id.startsWith("todo.") && s.attributes.supported_features & FEATURE_CREATE_ITEM)
    .sort((a, b) => getFriendlyName(a).localeCompare(getFriendlyName(b)));
  const requested = props.launchContext?.entityId;
  const preselected = lists?.some((s) => s.entity_id === requested) ? requested : lists?.[0]?.entity_id;

  async function add({ title, list: entityID }: { title: string; list?: string }) {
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
      {/* mounted once the lists are known, an earlier dropdown would replace the preselection with the first list */}
      {preselected && (
        <Form.Dropdown id="list" title="To-Do List" defaultValue={preselected}>
          {lists?.map((s) => (
            <Form.Dropdown.Item key={s.entity_id} value={s.entity_id} title={getFriendlyName(s)} />
          ))}
        </Form.Dropdown>
      )}
    </Form>
  );
}
