import { Action, ActionPanel, Form, Icon, Toast, popToRoot, showToast } from "@raycast/api";
import { FormValidation, showFailureToast, useForm } from "@raycast/utils";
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
  const [isSubmitting, setIsSubmitting] = useState(false);

  const { handleSubmit, itemProps, values, setValidationError } = useForm<TaskFormValues>({
    initialValues: {
      title: "",
      when: "",
      lengthMinutes: "15",
      urgent: false,
      notes: "",
      tags: "",
    },
    validation: {
      title: FormValidation.Required,
      when: (value) => {
        if (values.urgent && !(value ?? "").trim()) {
          return "Urgent needs a start time (e.g. today 3pm).";
        }
      },
      lengthMinutes: (value) => {
        const raw = (value ?? "").trim();
        if (!raw) return;
        const parsed = Number.parseInt(raw, 10);
        if (!Number.isInteger(parsed) || parsed < 5 || parsed > 24 * 60) {
          return "Enter between 5 and 1440 minutes.";
        }
      },
    },
    async onSubmit(formValues) {
      const title = (formValues.title ?? "").trim();
      const when = (formValues.when ?? "").trim();
      const minutesRaw = (formValues.lengthMinutes ?? "").trim();
      const lengthMinutes = minutesRaw ? Number.parseInt(minutesRaw, 10) : undefined;
      const tags = (formValues.tags ?? "")
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean);

      setIsSubmitting(true);
      const toast = await showToast({ style: Toast.Style.Animated, title: "Saving task..." });
      try {
        const reply = await createTask({
          title,
          when: when || undefined,
          lengthMinutes,
          urgent: formValues.urgent || undefined,
          notes: (formValues.notes ?? "").trim() || undefined,
          tags: tags.length > 0 ? tags : undefined,
        });

        toast.style = Toast.Style.Success;
        toast.title = reply.task.unscheduled ? "Saved as captured task" : "Saved to Little Monk";
        toast.message = "Your devices will pick it up on next sync.";
        await popToRoot();
      } catch (error) {
        await toast.hide();
        if (error instanceof ApiError && error.code === "unauthenticated") {
          await showFailureToast(error, {
            title: "Sign in required",
            primaryAction: {
              title: "Sign in to Little Monk",
              onAction: async (t) => {
                await t.hide();
                await signIn();
                await showToast({ style: Toast.Style.Success, title: "Signed in — submit again to save" });
              },
            },
          });
        } else {
          await showFailureToast(error, { title: "Couldn't save task" });
        }
      } finally {
        setIsSubmitting(false);
      }
    },
  });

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
              try {
                await signIn();
                await showToast({ style: Toast.Style.Success, title: "Signed in to Little Monk" });
              } catch (error) {
                await showFailureToast(error, { title: "Couldn't sign in" });
              }
            }}
          />
        </ActionPanel>
      }
    >
      <Form.TextField title="Task" placeholder="What do you intend to do?" {...itemProps.title} />
      <Form.TextField
        title="When"
        placeholder="Optional — e.g. today 3pm, tomorrow 9am"
        info="Leave empty to keep this as a Captured task without a time."
        {...itemProps.when}
      />
      <Form.TextField title="Minutes" placeholder="15" {...itemProps.lengthMinutes} />
      <Form.Checkbox
        label="Urgent (rings like an alarm at start)"
        info="Requires a start time."
        {...itemProps.urgent}
        onChange={(checked) => {
          itemProps.urgent.onChange?.(checked);
          if (!checked) setValidationError("when", undefined);
        }}
      />
      <Form.TextArea title="Notes" placeholder="Optional details" {...itemProps.notes} />
      <Form.TextField title="Tags" placeholder="Comma-separated, e.g. launch, writing" {...itemProps.tags} />
    </Form>
  );
}
