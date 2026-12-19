import { TODO_FEATURE_CREATE_ITEM } from "@components/widget/todo";
import { useWidgetDomainStates } from "@components/widget/utils";
import { ha } from "@lib/common";
import { getFriendlyName } from "@lib/utils";
import { Action, ActionPanel, Form, Icon, LaunchProps, popToRoot, showToast, Toast } from "@raycast/api";
import { useForm } from "@raycast/utils";

export default function AddTodoItemCommand(props: LaunchProps<{ launchContext?: { entityId?: string } }>) {
  const { states, isLoading } = useWidgetDomainStates("todo");
  const lists = states
    ?.filter((s) => s.entity_id.startsWith("todo.") && s.attributes.supported_features & TODO_FEATURE_CREATE_ITEM)
    .sort((a, b) => getFriendlyName(a).localeCompare(getFriendlyName(b)));
  const requested = props.launchContext?.entityId;
  // a requested list which cannot be written to is never replaced silently, the user has to choose
  const preselected = !requested
    ? lists?.[0]?.entity_id
    : lists?.some((s) => s.entity_id === requested)
      ? requested
      : "";

  const { handleSubmit, itemProps } = useForm<{ title: string; list?: string }>({
    validation: {
      title: (value) => (value?.trim() ? undefined : "Enter a title"),
    },
    async onSubmit({ title, list: entityID }) {
      const item = title.trim();
      if (!entityID) {
        const title = lists?.length ? "Choose a to-do list" : "No to-do list found";
        await showToast({ style: Toast.Style.Failure, title });
        return;
      }
      // a failed call shows its error and leaves the form as it is
      if (await ha.callService("todo", "add_item", { entity_id: entityID, item })) {
        await showToast({ style: Toast.Style.Success, title: "Item added", message: item });
        await popToRoot();
      }
    },
  });

  return (
    <Form
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Add Item" icon={Icon.Plus} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField title="Title" placeholder="Buy groceries" autoFocus {...itemProps.title} />
      {/* mounted once the lists are known, an earlier dropdown would replace the preselection with the first list */}
      {!!lists?.length && (
        <Form.Dropdown id="list" title="To-Do List" defaultValue={preselected}>
          {!preselected && <Form.Dropdown.Item value="" title="Choose a list" />}
          {lists?.map((s) => (
            <Form.Dropdown.Item key={s.entity_id} value={s.entity_id} title={getFriendlyName(s)} />
          ))}
        </Form.Dropdown>
      )}
    </Form>
  );
}
