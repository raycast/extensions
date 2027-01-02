import { Action, ActionPanel, Alert, confirmAlert, Form, Icon, showToast, Toast, useNavigation } from "@raycast/api";
import { useForm } from "@raycast/utils";
import { getPost, updatePost } from "../lib/api";
import { formatWhen } from "../lib/dates";
import { describeMedia } from "../lib/media";
import { describeSaved, findOvertaken, hasOwnCaptions, hasTime } from "../lib/posts";
import { getTime } from "../lib/tools";
import { showError } from "../lib/show-error";
import type { Post, UpdatePostInput } from "../lib/types";
import { useOneAtATime } from "../lib/use-one-at-a-time";

interface EditValues {
  caption: string;
  scheduledFor: Date | null;
  schedule: boolean;
}

/** Someone on the team was faster: nothing of theirs is replaced without a yes. */
function confirmOverwrite(latest: Post, overtaken: string[], changes: UpdatePostInput): Promise<boolean> {
  const time = getTime(latest);
  const now = [
    overtaken.includes("text") && `Text now: ${latest.caption || "None"}`,
    overtaken.includes("time") && `Time now: ${time ? formatWhen(new Date(time)) : "None"}`,
    overtaken.includes("media") && `Media now: ${describeMedia(latest.mediaUrls ?? []) || "None"}`,
  ];
  return confirmAlert({
    title: "This post changed while you were editing",
    message: now.filter(Boolean).join("\n\n"),
    primaryAction: {
      title: changes.schedule ? "Schedule Anyway" : "Replace With Mine",
      style: Alert.ActionStyle.Destructive,
    },
    dismissAction: { title: "Keep Editing" },
  });
}

/** The text and the time of a post that hasn't gone out. */
export function EditPostForm({ post, onSaved }: { post: Post; onSaved: () => void }) {
  const { pop } = useNavigation();
  const runOnce = useOneAtATime();
  const isDraft = post.status === "draft";
  const savedTime = hasTime(post) ? new Date(post.scheduledFor) : null;

  const { handleSubmit, itemProps, values } = useForm<EditValues>({
    initialValues: { caption: post.caption ?? "", scheduledFor: savedTime, schedule: false },
    validation: {
      caption: (value) => (value?.trim() || post.mediaUrls?.length ? undefined : "Write something"),
      scheduledFor: (value): string | undefined => {
        const isMoved = value?.getTime() !== savedTime?.getTime();
        if (!value) {
          // The API can move a draft's date, not remove it.
          return isDraft && !values.schedule && !savedTime ? undefined : "Pick a day and time";
        }
        const mustBeAhead = isMoved || values.schedule;
        return mustBeAhead && value.getTime() <= Date.now() ? "Pick a time that is still ahead" : undefined;
      },
    },
    onSubmit: (submitted) => runOnce(() => save(submitted)),
  });

  async function save({ caption, scheduledFor, schedule }: EditValues) {
    const goesOut = isDraft && schedule;
    const changes: UpdatePostInput = {
      ...(caption === (post.caption ?? "") ? {} : { caption }),
      ...(scheduledFor && scheduledFor.getTime() !== savedTime?.getTime()
        ? { scheduledFor: scheduledFor.toISOString() }
        : {}),
      ...(goesOut ? { schedule: true } : {}),
    };
    if (Object.keys(changes).length === 0) {
      pop();
      return;
    }
    const toast = await showToast({ style: Toast.Style.Animated, title: "Saving your changes" });
    try {
      const latest = await getPost(post.id);
      const overtaken = findOvertaken(post, latest, changes);
      if (overtaken.length > 0 && !(await confirmOverwrite(latest, overtaken, changes))) {
        await toast.hide();
        return;
      }
      const saved = await updatePost(post.id, changes);
      toast.style = Toast.Style.Success;
      toast.title = goesOut ? describeSaved(saved, "schedule") : "Changes saved";
      toast.message = scheduledFor && saved.status !== "draft" ? formatWhen(scheduledFor) : undefined;
      onSaved();
      pop();
    } catch (error) {
      await showError(error, "Your changes weren't saved");
    }
  }

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm
            icon={values.schedule ? Icon.Calendar : Icon.Check}
            onSubmit={handleSubmit}
            title={values.schedule ? "Schedule Post" : "Save Changes"}
          />
        </ActionPanel>
      }
      navigationTitle={isDraft ? "Edit Draft" : "Edit Post"}
    >
      <Form.TextArea placeholder="What do you want to post?" title="Post" {...itemProps.caption} />
      {hasOwnCaptions(post) && (
        <Form.Description text="Some accounts have their own text for this post. They keep it: change it in Postrippl." />
      )}
      <Form.DatePicker
        min={new Date()}
        title="Date and Time"
        type={Form.DatePicker.Type.DateTime}
        {...itemProps.scheduledFor}
      />
      {isDraft && <Form.Checkbox label="Schedule it for this time" title="Leave Drafts" {...itemProps.schedule} />}
    </Form>
  );
}
