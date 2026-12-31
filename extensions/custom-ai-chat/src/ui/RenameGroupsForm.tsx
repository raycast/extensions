import { Action, ActionPanel, Form, Icon, Toast, showToast, useNavigation } from "@raycast/api";
import { showFailureToast, useForm } from "@raycast/utils";
import { useMemo } from "react";
import { renameProvidersInYaml } from "../config/providers-writer";

interface GroupInfo {
  id: string;
  name: string;
}

interface RenameGroupsFormProps {
  groups: GroupInfo[];
  onSaved: () => void;
}

interface RenameValues extends Form.Values {
  [groupName: string]: string;
}

export function RenameGroupsForm({ groups, onSaved }: RenameGroupsFormProps) {
  const { pop } = useNavigation();

  const initialValues = useMemo(
    () => Object.fromEntries(groups.map((group) => [group.id, group.name])) as RenameValues,
    [groups],
  );

  const { handleSubmit, itemProps } = useForm<RenameValues>({
    initialValues,
    async onSubmit(values) {
      try {
        const renames = Object.fromEntries(groups.map((g) => [g.id, String(values[g.id] ?? "")]));
        await renameProvidersInYaml(renames);
        await showToast({ style: Toast.Style.Success, title: "Groups renamed" });
        onSaved();
        pop();
      } catch (error) {
        await showFailureToast(error, { title: "Failed to rename groups" });
      }
    },
  });

  return (
    <Form
      navigationTitle="Rename Groups"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save Names" icon={Icon.SaveDocument} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Description text="Rename groups. Leave a field empty to keep its current name." />
      {groups.map((group) => (
        <Form.TextField key={group.id} {...itemProps[group.id]} title={group.name} placeholder={group.name} />
      ))}
    </Form>
  );
}
