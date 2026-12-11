import { Action, ActionPanel, Form, Icon, Toast, popToRoot, showToast } from "@raycast/api";
import { useState } from "react";
import { ApiError, createTask } from "./lib/api";
import { signIn } from "./lib/oauth";

interface TaskFormValues {
  title: string;
  when: string;
  lengthMinutes: string;
  urgent: boolean;
  notes: string;
  tags: string;
}

export default function AddTaskCommand() {
  const [titleError, setTitleError] = useState<string | undefined>();
  const [whenError, setWhenError] = useState<string | undefined>();
  const [lengthError, setLengthError] = useState<string | undefined>();
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(values: TaskFormValues) {
    const title = values.title.trim();
    const when = values.when.trim();
    const minutesRaw = values.lengthMinutes.trim();

    if (!title) {
      setTitleError("Add a task title.");
      return;
    }

    let lengthMinutes: number | undefined;
    if (minutesRaw) {
      const parsed = Number.parseInt(minutesRaw, 10);
      if (!Number.isInteger(parsed) || parsed < 5 || parsed > 24 * 60) {
        setLengthError("Enter between 5 and 1440 minutes.");
        return;
      }
      lengthMinutes = parsed;
    }

    if (values.urgent && !when) {
      setWhenError("Urgent needs a start time (e.g. today 3pm).");
      return;
    }

    const tags = values.tags
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);

    setIsSubmitting(true);
    try {
      const reply = await createTask({
        title,
        when: when || undefined,
        lengthMinutes,
        urgent: values.urgent || undefined,
        notes: values.notes.trim() || undefined,
        tags: tags.length > 0 ? tags : undefined,
      });

      await showToast({
        style: Toast.Style.Success,
        title: reply.task.unscheduled ? "Saved as captured task" : "Saved to Little Monk",
        message: "Your devices will pick it up on next sync.",
      });
      await popToRoot();
    } catch (error) {
      if (error instanceof ApiError && error.code === "unauthenticated") {
        await showToast({
          style: Toast.Style.Failure,
          title: "Sign in required",
          message: "Connect your Little Monk account first.",
          primaryAction: {
            title: "Sign in to Little Monk",
            onAction: async (toast) => {
              await toast.hide();
              await signIn();
              await showToast({ style: Toast.Style.Success, title: "Signed in — submit again to save" });
            },
          },
        });
      } else {
        await showToast({
          style: Toast.Style.Failure,
          title: "Couldn't save task",
          message: error instanceof Error ? error.message : "Try again.",
        });
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <Form
      isLoading={isSubmitting}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Add Task" icon={Icon.Plus} onSubmit={handleSubmit} />
          <Action
            title="Sign in to Little Monk"
            icon={Icon.Person}
            onAction={async () => {
              await signIn();
              await showToast({ style: Toast.Style.Success, title: "Signed in to Little Monk" });
            }}
          />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="title"
        title="Task"
        placeholder="What do you intend to do?"
        error={titleError}
        onChange={() => setTitleError(undefined)}
      />
      <Form.TextField
        id="when"
        title="When"
        placeholder="Optional — e.g. today 3pm, tomorrow 9am"
        info="Leave empty to keep this as a Captured task without a time."
        error={whenError}
        onChange={() => setWhenError(undefined)}
      />
      <Form.TextField
        id="lengthMinutes"
        title="Minutes"
        defaultValue="15"
        placeholder="15"
        error={lengthError}
        onChange={() => setLengthError(undefined)}
      />
      <Form.Checkbox
        id="urgent"
        label="Urgent (rings like an alarm at start)"
        defaultValue={false}
        info="Requires a start time."
      />
      <Form.TextArea id="notes" title="Notes" placeholder="Optional details" />
      <Form.TextField id="tags" title="Tags" placeholder="Comma-separated, e.g. launch, writing" />
    </Form>
  );
}
