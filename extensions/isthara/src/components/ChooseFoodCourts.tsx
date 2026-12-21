import { Action, ActionPanel, Form, Icon, useNavigation } from "@raycast/api";
import { useState } from "react";
import { FoodCourtOption, courtLabels } from "../lib/foodcourts";

type Props = {
  courts: FoodCourtOption[] | undefined;
  selected: string[];
  onSave: (ids: string[]) => Promise<void>;
  /** Shown in place of Order Food on first launch, so there's nothing to go back to. */
  firstRun?: boolean;
};

/** The food courts Order Food searches, picked with Raycast's tag picker. */
export function ChooseFoodCourts({ courts, selected, onSave, firstRun }: Props) {
  const { pop } = useNavigation();
  const [ids, setIds] = useState(selected);
  const [error, setError] = useState<string>();
  const labels = courtLabels(courts ?? []);

  async function submit() {
    if (ids.length === 0) return setError("Choose at least one food court");
    await onSave(ids);
    if (!firstRun) pop();
  }

  return (
    <Form
      isLoading={!courts}
      navigationTitle="Choose Food Courts"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save" icon={Icon.Checkmark} onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.TagPicker
        id="courts"
        title="Food Courts"
        placeholder="Search food courts"
        value={ids}
        error={error}
        onChange={(v) => {
          setIds(v);
          setError(undefined);
        }}
      >
        {(courts ?? []).map((c) => (
          <Form.TagPicker.Item
            key={c.id}
            value={c.id}
            title={labels.get(c.id) ?? c.title}
            icon={c.deliveryOnly ? Icon.Car : Icon.Building}
          />
        ))}
      </Form.TagPicker>
    </Form>
  );
}
