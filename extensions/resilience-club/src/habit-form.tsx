import { Action, ActionPanel, Form, Icon, showToast, Toast } from "@raycast/api";
import { FormValidation, showFailureToast, useForm } from "@raycast/utils";
import { createHabit } from "./api";

const weekDays = [
  { index: 1, title: "Monday" },
  { index: 2, title: "Tuesday" },
  { index: 3, title: "Wednesday" },
  { index: 4, title: "Thursday" },
  { index: 5, title: "Friday" },
  { index: 6, title: "Saturday" },
  { index: 0, title: "Sunday" },
];

export default function HabitForm(props: { onSave: () => void }) {
  const { handleSubmit, itemProps } = useForm<HabitFormValues>({
    initialValues: {
      days: weekDays.map((weekDay) => String(weekDay.index)),
      name: "",
    },
    onSubmit: async (formValues) => {
      const toast = await showToast({ style: Toast.Style.Animated, title: "Creating habit" });

      try {
        const habit = await createHabit({
          days: formValues.days.map(Number),
          name: formValues.name.trim(),
        });

        toast.style = Toast.Style.Success;
        toast.title = "Habit created";
        toast.message = habit.name;

        props.onSave();
      } catch (error) {
        await toast.hide();
        await showFailureToast(error, { title: "Could not create the habit" });
      }
    },
    validation: {
      days: (days) => (days?.length ? undefined : "Pick at least one day"),
      name: FormValidation.Required,
    },
  });

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm icon={Icon.Plus} onSubmit={handleSubmit} title="Create Habit" />
        </ActionPanel>
      }
      navigationTitle="Create Habit"
    >
      <Form.TextField placeholder="Read 20 pages" title="Name" {...itemProps.name} />
      <Form.TagPicker title="Days" {...itemProps.days}>
        {weekDays.map((weekDay) => (
          <Form.TagPicker.Item key={weekDay.index} title={weekDay.title} value={String(weekDay.index)} />
        ))}
      </Form.TagPicker>
      <Form.Description text="The emoji is picked from the name. Change it, the time or the steps on the website." />
    </Form>
  );
}
