import { Action, ActionPanel, Form, Icon, showToast, Toast, useNavigation } from "@raycast/api";
import { FormValidation, showFailureToast, useForm } from "@raycast/utils";
import { randomUUID } from "node:crypto";
import { useRef } from "react";
import { getClient } from "./automatio";
import { AutomatioError } from "./client";
import { TaskView } from "./task-view";

type Values = { goal: string };

type Props = {
  initialGoal?: string;
  enableDrafts?: boolean;
  navigationTitle?: string;
  /** The task whose conversation this one continues. */
  continues?: string;
  onStart?: () => void;
};

export function TaskForm({ initialGoal, enableDrafts, navigationTitle, continues, onStart }: Props) {
  const { push } = useNavigation();
  const isStarting = useRef(false);
  // One id per intent. It stays the same while it is unknown whether the task started,
  // so pressing Return again after a lost connection never pays for a second task.
  const request = useRef<{ goal: string; id: string }>(undefined);

  const { handleSubmit, itemProps, reset } = useForm<Values>({
    initialValues: { goal: initialGoal ?? "" },
    validation: { goal: FormValidation.Required },
    async onSubmit(values) {
      if (isStarting.current) return;
      isStarting.current = true;
      const goal = values.goal.trim();
      if (request.current?.goal !== goal) request.current = { goal, id: randomUUID() };
      const toast = await showToast({ style: Toast.Style.Animated, title: "Starting task" });
      try {
        const task = await getClient().startTask({ goal, requestId: request.current.id, continues });
        request.current = undefined;
        await toast.hide();
        reset({ goal: "" });
        onStart?.();
        push(<TaskView jobId={task.jobId} title={goal} />);
      } catch (error) {
        // The API said no: nothing started, so the next try is a new request.
        if (error instanceof AutomatioError && !error.isPassing) request.current = undefined;
        await showFailureToast(error, { title: "Could not start the task" });
      } finally {
        isStarting.current = false;
      }
    },
  });

  return (
    <Form
      enableDrafts={enableDrafts}
      navigationTitle={navigationTitle}
      actions={
        <ActionPanel>
          <Action.SubmitForm title={continues ? "Send" : "Run Task"} icon={Icon.Play} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextArea
        {...itemProps.goal}
        title={continues ? "Message" : "Task"}
        placeholder={
          continues
            ? "Answer the agent, or ask for the next step"
            : "Find the three newest articles about heat pumps and write one sentence about each"
        }
      />
      {!continues && (
        <Form.Description text="The agent works in the cloud. You can close Raycast; the result stays in My Tasks." />
      )}
    </Form>
  );
}
