import {
  Action,
  ActionPanel,
  Alert,
  Color,
  confirmAlert,
  Form,
  Icon,
  Keyboard,
  List,
  useNavigation,
} from "@raycast/api";
import { useCachedPromise, useForm } from "@raycast/utils";
import {
  createRoutine,
  listRoutines,
  removeRoutine,
  Routine,
  runRoutineNow,
  validateRoutinePrompt,
  validateSchedule,
} from "./lib/agent";
import { openCommand, withToast } from "./lib/ui";
import { errorMessage } from "./lib/yab";

const SCHEDULE_EXAMPLES =
  "Examples: weekdays 9:00 · daily 9:00,18:00 · monthly 1 9:00 · first monday 9:00 · every 2 weeks mon 9:00 · yearly oct 6 9:00. Times are this Mac's local time.";

export default function Command() {
  const { data, isLoading, error, revalidate } = useCachedPromise(listRoutines, [], {
    keepPreviousData: true,
    failureToastOptions: { title: "Couldn't Read Yab's Routines" },
  });
  const routines = data ?? [];

  const createAction = (
    <Action.Push
      title="Create Routine…"
      icon={Icon.Plus}
      shortcut={Keyboard.Shortcut.Common.New}
      target={<CreateRoutineForm onCreated={revalidate} />}
    />
  );

  async function runNow(routine: Routine) {
    const started = await withToast(
      { working: "Starting Routine…", done: "Routine Started", failed: "Couldn't Run the Routine" },
      () => runRoutineNow(routine.id),
    );
    if (started) revalidate();
  }

  async function remove(routine: Routine) {
    const confirmed = await confirmAlert({
      title: "Remove This Routine?",
      message: `${routine.schedule}: ${routine.prompt}`,
      primaryAction: { title: "Remove Routine", style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) return;
    await withToast(
      { working: "Removing Routine…", done: "Routine Removed", failed: "Couldn't Remove the Routine" },
      () => removeRoutine(routine.id),
    );
    revalidate();
  }

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search routines by task or schedule">
      <List.EmptyView
        icon={error ? Icon.Warning : Icon.Clock}
        title={error ? "Couldn't Read Yab's Routines" : "No Routines"}
        description={error ? errorMessage(error) : "A routine runs a task for you on a schedule while Yab is open."}
        actions={
          <ActionPanel>
            {createAction}
            <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />
          </ActionPanel>
        }
      />
      {routines.map((routine) => {
        const accessories: List.Item.Accessory[] = [];
        if (routine.detail) accessories.push({ text: routine.detail.split("\n")[0], tooltip: routine.detail });
        if (routine.paused) accessories.push({ tag: { value: "Paused", color: Color.Orange } });
        return (
          <List.Item
            key={routine.id}
            icon={
              routine.paused
                ? { source: Icon.Pause, tintColor: Color.Orange }
                : { source: Icon.Clock, tintColor: Color.Blue }
            }
            title={routine.prompt}
            subtitle={routine.schedule}
            keywords={[routine.id, routine.schedule]}
            accessories={accessories}
            actions={
              <ActionPanel title={routine.schedule}>
                <ActionPanel.Section>
                  <Action title="Run Now" icon={Icon.Play} onAction={() => runNow(routine)} />
                  <Action.CopyToClipboard title="Copy Task" content={routine.prompt} />
                </ActionPanel.Section>
                <ActionPanel.Section>
                  {createAction}
                  <Action
                    title="Show Agent Sessions"
                    icon={Icon.BulletPoints}
                    onAction={() => openCommand("sessions")}
                  />
                  <Action.CopyToClipboard title="Copy Routine ID" content={routine.id} />
                  <Action
                    title="Refresh"
                    icon={Icon.ArrowClockwise}
                    shortcut={Keyboard.Shortcut.Common.Refresh}
                    onAction={revalidate}
                  />
                </ActionPanel.Section>
                <ActionPanel.Section>
                  <Action
                    title="Remove Routine"
                    icon={Icon.Trash}
                    style={Action.Style.Destructive}
                    shortcut={Keyboard.Shortcut.Common.Remove}
                    onAction={() => remove(routine)}
                  />
                </ActionPanel.Section>
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}

interface RoutineValues {
  schedule: string;
  prompt: string;
}

function CreateRoutineForm({ onCreated }: { onCreated: () => void }) {
  const { pop } = useNavigation();
  const { handleSubmit, itemProps } = useForm<RoutineValues>({
    async onSubmit(values) {
      const created = await withToast(
        {
          working: "Creating Routine…",
          done: (said: string) => said || "Routine Created",
          failed: "Couldn't Create the Routine",
        },
        () => createRoutine(values.schedule, values.prompt),
      );
      if (!created) return;
      onCreated();
      pop();
    },
    validation: {
      schedule: (value) => validateSchedule(value ?? ""),
      prompt: (value) => validateRoutinePrompt(value ?? ""),
    },
  });

  return (
    <Form
      navigationTitle="Create Routine"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Create Routine" icon={Icon.Plus} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField title="Schedule" placeholder="weekdays 9:00" info={SCHEDULE_EXAMPLES} {...itemProps.schedule} />
      <Form.TextArea
        title="Task"
        placeholder="Check my mail for anything that needs an answer today"
        {...itemProps.prompt}
      />
      <Form.Description text="Routines run while Yab is open. A run missed while Yab was closed happens once when it next opens." />
    </Form>
  );
}
