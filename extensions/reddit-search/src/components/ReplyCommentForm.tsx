import { Action, ActionPanel, Form, Icon, Toast, showToast, useNavigation } from "@raycast/api";
import { FormValidation, showFailureToast, useForm } from "@raycast/utils";
import { useRef, useState } from "react";
import { getRedditOAuthClient } from "../oauth/redditOAuthClient";

interface ReplyFormValues {
  body: string;
}

export interface ReplyCommentFormProps {
  /** Target fullname (`t3_...` post, `t1_...` comment, or `t4_...` message). */
  targetFullname: string;
  /** Context heading describing what is being replied to. */
  targetLabel: string;
  /** Optional excerpt of the parent post/comment/message. */
  targetPreview?: string;
  /** Callback invoked after a reply succeeds so the parent list can revalidate. */
  onSubmitted?: () => void;
}

export function ReplyCommentForm({ targetFullname, targetLabel, targetPreview, onSubmitted }: ReplyCommentFormProps) {
  const { pop } = useNavigation();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const submittingRef = useRef(false);

  const { handleSubmit, itemProps } = useForm<ReplyFormValues>({
    validation: {
      body: FormValidation.Required,
    },
    async onSubmit(values) {
      if (submittingRef.current) return;
      submittingRef.current = true;
      setIsSubmitting(true);
      try {
        const toast = await showToast({ style: Toast.Style.Animated, title: "Posting Reply..." });
        await getRedditOAuthClient().replyComment(targetFullname, values.body);
        toast.style = Toast.Style.Success;
        toast.title = "Reply Posted";
        onSubmitted?.();
        pop();
      } catch (error) {
        await showFailureToast(error, { title: "Failed to Post Reply" });
      } finally {
        submittingRef.current = false;
        setIsSubmitting(false);
      }
    },
  });

  return (
    <Form
      isLoading={isSubmitting}
      navigationTitle="Write Reply"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Post Reply" icon={Icon.Message} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Description title="Replying To" text={targetLabel} />
      {targetPreview && (
        <Form.Description
          title="Context"
          text={targetPreview.length > 260 ? `${targetPreview.slice(0, 260)}\u2026` : targetPreview}
        />
      )}
      <Form.TextArea
        title="Reply"
        placeholder="Write your reply in Markdown..."
        enableMarkdown
        autoFocus
        {...itemProps.body}
      />
    </Form>
  );
}
