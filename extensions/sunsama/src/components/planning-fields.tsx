import { Color, Form, Icon } from "@raycast/api";
import { PRIORITIES, PRIORITY_KEYS } from "../lib/priority";
import { getObjectives } from "../lib/sunsama-client";
import { useAccountPromise } from "../lib/use-account-promise";

interface Props {
  mode: Partial<Form.ItemProps<string>> & { id: string };
  priority: Partial<Form.ItemProps<string>> & { id: string };
  dueDate: Partial<Form.ItemProps<Date | null>> & { id: string };
  objective: Partial<Form.ItemProps<string>> & { id: string };
  /** The task's day (YYYY-MM-DD), whose week the objectives come from. */
  day: string;
}

/** Focus mode, priority, due date and objective, shared by both task forms. */
export function PlanningFields({
  mode,
  priority,
  dueDate,
  objective,
  day,
}: Props) {
  // Optional extras: failing to load them leaves the rest of the form usable.
  const {
    data: objectives = [],
    isLoading,
    error,
  } = useAccountPromise(getObjectives, [day], { onError: () => undefined });
  const selected = objective.value;

  return (
    <>
      <Form.Dropdown
        {...mode}
        title="Focus Mode"
        info="Focused gives the task time to itself. Parallel lets it run alongside other Parallel tasks."
      >
        <Form.Dropdown.Item
          value="focused"
          title="Focused"
          icon={Icon.Headphones}
        />
        <Form.Dropdown.Item
          value="parallel"
          title="Parallel"
          icon={Icon.Shuffle}
        />
      </Form.Dropdown>
      <Form.Dropdown {...priority} title="Priority">
        <Form.Dropdown.Item value="" title="None" />
        {PRIORITY_KEYS.map((key) => (
          <Form.Dropdown.Item
            key={key}
            value={key}
            title={PRIORITIES[key].title}
            icon={{
              source: Icon.Exclamationmark,
              tintColor: PRIORITIES[key].color,
            }}
          />
        ))}
      </Form.Dropdown>
      <Form.DatePicker
        {...dueDate}
        title="Due Date"
        type={Form.DatePicker.Type.Date}
      />
      <Form.Dropdown {...objective} title="Objective" isLoading={isLoading}>
        <Form.Dropdown.Item value="" title="None" />
        {/* The selected objective can be missing: still loading, or from
            another week. Without an item of its own the field would reset. */}
        {selected && !objectives.some((o) => o.id === selected) && (
          <Form.Dropdown.Item
            value={selected}
            title="Current Objective"
            icon={Icon.BullsEye}
          />
        )}
        {objectives.map((o) => (
          <Form.Dropdown.Item
            key={o.id}
            value={o.id}
            title={o.title}
            icon={
              o.completed
                ? { source: Icon.CheckCircle, tintColor: Color.Green }
                : Icon.BullsEye
            }
          />
        ))}
      </Form.Dropdown>
      {/* Not the field's own error: that would block submitting the form. */}
      {error && (
        <Form.Description text="Couldn't load objectives. You can still save the task." />
      )}
    </>
  );
}
