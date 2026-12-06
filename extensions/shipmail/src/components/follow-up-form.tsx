import { Action, ActionPanel, Form, Icon, useNavigation } from "@raycast/api";
import { useState, type ReactElement } from "react";

export function FollowUpForm(props: { readonly onPick: (date: Date) => Promise<void> }): ReactElement {
  const { pop } = useNavigation();
  const [date, setDate] = useState<Date | null>(null);
  const [error, setError] = useState<string | undefined>();
  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Set Follow-Up"
            icon={Icon.Alarm}
            onSubmit={async () => {
              if (!date || date.getTime() <= Date.now()) {
                setError("Pick a time in the future");
                return;
              }
              await props.onPick(date);
              pop();
            }}
          />
        </ActionPanel>
      }
    >
      <Form.DatePicker
        id="followUpAt"
        title="Follow Up At"
        value={date}
        error={error}
        onChange={(value) => {
          setDate(value);
          setError(undefined);
        }}
      />
    </Form>
  );
}
