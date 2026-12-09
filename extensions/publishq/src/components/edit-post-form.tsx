import type PublishQ from "@publishq/sdk";
import type { Post } from "@publishq/sdk";
import { Action, ActionPanel, Form, Icon, showToast, Toast, useNavigation } from "@raycast/api";
import { useForm } from "@raycast/utils";
import { unwrap } from "../lib/api";
import { buildUpdatePostRequest, EditMode, EditPostValues, editModes, validateEditPost } from "../lib/edit-post";
import { postTitle } from "../lib/posts";
import { nextSlot, SLOT_MINUTES, TIME_SLOTS } from "../lib/schedule";

type FormValues = Omit<EditPostValues, "mode"> & { mode: string };

function initialSchedule(post: Post): { scheduleDate: Date; scheduleTime: string } {
  if (!post.scheduledAt) {
    const slot = nextSlot();
    return { scheduleDate: slot.date, scheduleTime: slot.time };
  }
  const at = new Date(post.scheduledAt);
  const minutes = Math.floor((at.getHours() * 60 + at.getMinutes()) / SLOT_MINUTES) * SLOT_MINUTES;
  return {
    scheduleDate: new Date(at.getFullYear(), at.getMonth(), at.getDate()),
    scheduleTime: TIME_SLOTS[minutes / SLOT_MINUTES],
  };
}

export function EditPostForm({ client, post, onUpdated }: { client: PublishQ; post: Post; onUpdated: () => void }) {
  const { pop } = useNavigation();
  const modes = editModes(post.status);

  const { handleSubmit, itemProps, values, setValidationError } = useForm<FormValues>({
    initialValues: { content: post.content, mode: "keep", ...initialSchedule(post) },
    async onSubmit(formValues) {
      const editValues: EditPostValues = { ...formValues, mode: formValues.mode as EditMode };
      const errors = validateEditPost(editValues);
      const fields = Object.keys(errors) as (keyof FormValues)[];
      if (fields.length > 0) {
        fields.forEach((field) => setValidationError(field, errors[field]));
        return false;
      }
      const body = buildUpdatePostRequest(post, editValues);
      if (!body) {
        pop();
        return true;
      }

      const toast = await showToast({ style: Toast.Style.Animated, title: "Saving changes…" });
      try {
        await unwrap(client.posts.update(post.id, body));
        toast.style = Toast.Style.Success;
        toast.title = body.publishNow ? "Publishing now" : body.scheduledAt ? "Rescheduled" : "Post updated";
        onUpdated();
        pop();
        return true;
      } catch (error) {
        toast.style = Toast.Style.Failure;
        toast.title = "Could not update the post";
        toast.message = error instanceof Error ? error.message : String(error);
        return false;
      }
    },
  });

  return (
    <Form
      navigationTitle={`Edit: ${postTitle(post, 40)}`}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save Changes" icon={Icon.Check} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextArea
        title="Post"
        placeholder="What do you want to share?"
        enableMarkdown={false}
        {...itemProps.content}
      />
      <Form.Dropdown title="When" {...itemProps.mode}>
        {modes.map((mode) => (
          <Form.Dropdown.Item key={mode.value} value={mode.value} title={mode.title} />
        ))}
      </Form.Dropdown>
      {values.mode === "schedule" && (
        <>
          <Form.DatePicker title="Date" type={Form.DatePicker.Type.Date} {...itemProps.scheduleDate} />
          <Form.Dropdown title="Time" info="Your local time" {...itemProps.scheduleTime}>
            {TIME_SLOTS.map((slot) => (
              <Form.Dropdown.Item key={slot} value={slot} title={slot} />
            ))}
          </Form.Dropdown>
        </>
      )}
    </Form>
  );
}
