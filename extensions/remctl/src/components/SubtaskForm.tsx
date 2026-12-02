import { Action, ActionPanel, Form, Icon, useNavigation } from "@raycast/api";
import type { Reminder } from "../lib/types";

export function SubtaskForm({
  parent,
  onSubmit,
}: {
  parent: Reminder;
  onSubmit: (titles: string[]) => Promise<unknown>;
}) {
  const { pop } = useNavigation();
  return (
    <Form
      navigationTitle={`Subtasks for ${parent.title}`}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Add Subtasks"
            icon={Icon.PlusCircle}
            onSubmit={async (values: { subtasks: string }) => {
              const titles = values.subtasks
                .split("\n")
                .map((line) => line.replace(/^[-*•]\s*/, "").trim())
                .filter(Boolean);
              if (!titles.length) return;
              pop();
              await onSubmit(titles);
            }}
          />
        </ActionPanel>
      }
    >
      <Form.Description title="Parent" text={parent.title} />
      <Form.TextArea
        id="subtasks"
        title="Subtasks"
        placeholder={"One per line\nBook flights\nPack chargers"}
        autoFocus
      />
    </Form>
  );
}
