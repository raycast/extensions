import { Action, ActionPanel, Form, Icon, Keyboard, List, showToast, Toast, useNavigation } from "@raycast/api";
import { showFailureToast, useCachedPromise, useForm } from "@raycast/utils";
import { listGoals, updateGoal, type ReadingGoal } from "./api/microblog";
import { ListLoadError } from "./components/ListLoadError";

export default function Command(): React.JSX.Element {
  const { data, error, isLoading, revalidate } = useCachedPromise(listGoals, [], {
    failureToastOptions: { title: "Could not load reading goals" },
  });
  const goals = data ?? [];

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search goals…">
      {!isLoading &&
        (error ? (
          <ListLoadError title="Could not load reading goals" error={error} onRetry={revalidate} />
        ) : (
          <List.EmptyView
            icon={Icon.Trophy}
            title="No reading goals"
            description="Set a yearly goal on micro.blog/account/bookshelves first."
          />
        ))}
      {goals.map((goal) => {
        const pct = goal.value > 0 ? Math.min(100, Math.round((goal.progress / goal.value) * 100)) : 0;
        return (
          <List.Item
            key={goal.id}
            icon={Icon.Trophy}
            title={goal.title}
            subtitle={goal.year ? String(goal.year) : undefined}
            accessories={[{ text: `${goal.progress} / ${goal.value}` }, { tag: `${pct}%` }]}
            actions={
              <ActionPanel>
                <Action.Push
                  title="Edit Goal…"
                  icon={Icon.Pencil}
                  shortcut={Keyboard.Shortcut.Common.Edit}
                  target={<GoalForm goal={goal} onDone={revalidate} />}
                />
                <Action.OpenInBrowser title="Open on Micro.blog" url={goal.url} />
                <Action
                  title="Refresh"
                  icon={Icon.ArrowClockwise}
                  shortcut={Keyboard.Shortcut.Common.Refresh}
                  onAction={revalidate}
                />
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}

type GoalValues = {
  value: string;
  progress: string;
};

function isNonnegativeWholeNumber(value: string | undefined): boolean {
  const digits = value?.trim() ?? "";
  return /^\d+$/.test(digits) && Number.isSafeInteger(Number(digits));
}

function GoalForm({ goal, onDone }: { goal: ReadingGoal; onDone: () => void }): React.JSX.Element {
  const { pop } = useNavigation();
  const { handleSubmit, itemProps } = useForm<GoalValues>({
    initialValues: { value: String(goal.value), progress: "" },
    onSubmit: submit,
    validation: {
      value: (value) => (isNonnegativeWholeNumber(value) ? undefined : "Enter a nonnegative whole number"),
      progress: (progress) =>
        !progress?.trim() || isNonnegativeWholeNumber(progress) ? undefined : "Enter a nonnegative whole number",
    },
  });

  async function submit({ value, progress }: GoalValues): Promise<void> {
    const target = Number(value);
    const manualProgress = progress.trim() ? Number(progress) : undefined;
    const toast = await showToast({ style: Toast.Style.Animated, title: "Updating goal…" });
    try {
      await updateGoal(goal.id, target, manualProgress);
      toast.style = Toast.Style.Success;
      toast.title = "Goal updated";
      onDone();
      pop();
    } catch (error) {
      toast.hide();
      await showFailureToast(error, { title: "Update failed" });
    }
  }

  return (
    <Form
      navigationTitle={`Edit ${goal.title}`}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save Goal" onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField {...itemProps.value} title="Books to read" placeholder="24" autoFocus />
      <Form.TextField
        {...itemProps.progress}
        title="Progress override"
        placeholder="Leave blank — Micro.blog tracks this automatically"
      />
    </Form>
  );
}
