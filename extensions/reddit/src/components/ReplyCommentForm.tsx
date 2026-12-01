import { useRef, useState } from "react";
import { Action, ActionPanel, Form, Icon, Toast, showToast, useNavigation } from "@raycast/api";
import { FormValidation, showFailureToast, useForm } from "@raycast/utils";
import { getRedditClient } from "../lib/client";
import { truncateLine } from "../lib/format";

interface ReplyFormValues {
  body: string;
}

export interface ReplyCommentFormProps {
  targetFullname: string;
  targetLabel: string;
  targetPreview?: string;
  onReplied?: () => unknown;
}

/** Pushed form to post a reply comment to a Reddit post or comment (requires sign-in). */
export function ReplyCommentForm({ targetFullname, targetLabel, targetPreview, onReplied }: ReplyCommentFormProps) {
  const { pop } = useNavigation();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const submittingRef = useRef(false);

  const { handleSubmit, itemProps } = useForm<ReplyFormValues>({
    onSubmit: async (values) => {
      if (submittingRef.current) return;
      submittingRef.current = true;
      setIsSubmitting(true);
      const toast = await showToast({ style: Toast.Style.Animated, title: "Posting reply..." });
      try {
        await getRedditClient().replyComment(targetFullname, values.body);
        toast.style = Toast.Style.Success;
        toast.title = "Reply posted";
        if (onReplied) {
          await onReplied();
        }
        pop();
      } catch (error) {
        await showFailureToast(error, { title: "Failed to post reply" });
      } finally {
        submittingRef.current = false;
        setIsSubmitting(false);
      }
    },
    validation: {
      body: FormValidation.Required,
    },
  });

  return (
    <Form
      navigationTitle={`Reply to ${truncateLine(targetLabel, 36)}`}
      isLoading={isSubmitting}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Post Reply" icon={Icon.SpeechBubble} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Description title="Replying To" text={targetLabel} />
      {targetPreview ? <Form.Description title="Context" text={truncateLine(targetPreview, 220)} /> : null}
      <Form.TextArea {...itemProps.body} title="Reply (Markdown)" placeholder="Write your reply..." autoFocus />
    </Form>
  );
}
