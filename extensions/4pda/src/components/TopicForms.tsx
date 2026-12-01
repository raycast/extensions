import { useRef, useState } from "react";
import { Action, ActionPanel, Alert, Form, Icon, Toast, confirmAlert, showToast, useNavigation } from "@raycast/api";
import { FormValidation, showFailureToast, useForm } from "@raycast/utils";
import { fourPda } from "../lib/client";
import { getErrorDescription } from "../lib/errors";
import { truncateText } from "../lib/markdown";
import type { ForumPost } from "../lib/types";

interface ReplyPostFormProps {
  topicId: number;
  topicTitle: string;
  quotePost?: ForumPost;
  onReplied?: () => void;
}

interface ReplyFormValues {
  message: string;
  includeQuote: boolean;
}

/** Pushed form for posting an authenticated reply to a 4PDA topic (single non-retried POST). */
export function ReplyPostForm({ topicId, topicTitle, quotePost, onReplied }: ReplyPostFormProps) {
  const { pop } = useNavigation();
  const submittingRef = useRef(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const { handleSubmit, itemProps } = useForm<ReplyFormValues>({
    initialValues: {
      message: "",
      includeQuote: Boolean(quotePost),
    },
    validation: {
      message: FormValidation.Required,
    },
    async onSubmit(values) {
      if (submittingRef.current) return;
      submittingRef.current = true;
      setIsSubmitting(true);

      try {
        const toast = await showToast({
          style: Toast.Style.Animated,
          title: "Posting Reply to 4PDA...",
        });

        const result = await fourPda.replyToTopic({
          topicId,
          message: values.message,
          quotePost: values.includeQuote ? quotePost : undefined,
        });

        if (!result.ok) {
          throw new Error(result.error || "4PDA rejected the reply.");
        }

        toast.style = Toast.Style.Success;
        toast.title = "Reply Posted";
        toast.message = result.post_id ? `Created post #${result.post_id}` : topicTitle;
        onReplied?.();
        pop();
      } catch (err) {
        const desc = getErrorDescription(err);
        await showFailureToast(err, { title: desc.title });
      } finally {
        submittingRef.current = false;
        setIsSubmitting(false);
      }
    },
  });

  return (
    <Form
      isLoading={isSubmitting}
      navigationTitle="Reply to Topic"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Post Reply" icon={Icon.Message} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Description title="Topic" text={topicTitle} />
      {quotePost && (
        <Form.Checkbox
          id="includeQuote"
          title="Quote"
          label={`Quote ${quotePost.author} (post #${quotePost.post_number ?? quotePost.post_id})`}
          value={itemProps.includeQuote.value}
          onChange={itemProps.includeQuote.onChange}
        />
      )}
      {quotePost && (
        <Form.Description
          title="Quoted Excerpt"
          text={truncateText(quotePost.text.replace(/\s+/g, " ").trim(), 220).text}
        />
      )}
      <Form.TextArea
        id="message"
        title="Reply Message"
        placeholder="Write your reply (supports 4PDA BBCode)..."
        info="Sent as a single non-retried windows-1251 POST to avoid duplicate replies."
        value={itemProps.message.value}
        error={itemProps.message.error}
        onChange={itemProps.message.onChange}
        onBlur={itemProps.message.onBlur}
      />
    </Form>
  );
}

interface ReputationFormProps {
  userId: number;
  username: string;
  postId?: number;
  onSubmitted?: () => void;
}

interface ReputationFormValues {
  vote: string;
  reason: string;
}

/** Pushed form for changing a 4PDA user's forum reputation (+1 / -1). */
export function ReputationForm({ userId, username, postId, onSubmitted }: ReputationFormProps) {
  const { pop } = useNavigation();
  const submittingRef = useRef(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const { handleSubmit, itemProps } = useForm<ReputationFormValues>({
    initialValues: {
      vote: "up",
      reason: "",
    },
    validation: {
      reason: FormValidation.Required,
    },
    async onSubmit(values) {
      if (submittingRef.current) return;

      const direction = values.vote === "down" ? "down" : "up";
      if (direction === "down") {
        const confirmed = await confirmAlert({
          title: `Lower Reputation for ${username}?`,
          message: "Downvoting a user's reputation is permanent on 4PDA.",
          primaryAction: {
            title: "Downvote (-1)",
            style: Alert.ActionStyle.Destructive,
          },
        });
        if (!confirmed) return;
      }

      submittingRef.current = true;
      setIsSubmitting(true);
      try {
        const toast = await showToast({
          style: Toast.Style.Animated,
          title: "Updating Reputation...",
        });

        const result = await fourPda.changeUserReputation({
          userId,
          vote: direction,
          reason: values.reason,
          postId,
        });

        if (!result.ok) {
          throw new Error(result.error || "4PDA rejected the reputation change.");
        }

        toast.style = Toast.Style.Success;
        toast.title = direction === "up" ? "Reputation Increased (+1)" : "Reputation Decreased (-1)";
        toast.message = result.message || username;
        onSubmitted?.();
        pop();
      } catch (err) {
        const desc = getErrorDescription(err);
        await showFailureToast(err, { title: desc.title });
      } finally {
        submittingRef.current = false;
        setIsSubmitting(false);
      }
    },
  });

  return (
    <Form
      isLoading={isSubmitting}
      navigationTitle={`Reputation · ${username}`}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Submit Reputation Change" icon={Icon.Star} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Description title="User" text={`${username} (ID ${userId})`} />
      <Form.Dropdown id="vote" title="Direction" value={itemProps.vote.value} onChange={itemProps.vote.onChange}>
        <Form.Dropdown.Item value="up" title="Upvote (+1)" icon={Icon.PlusCircle} />
        <Form.Dropdown.Item value="down" title="Downvote (-1)" icon={Icon.MinusCircle} />
      </Form.Dropdown>
      <Form.TextField
        id="reason"
        title="Reason"
        placeholder="Explain why you are changing this user's reputation..."
        value={itemProps.reason.value}
        error={itemProps.reason.error}
        onChange={itemProps.reason.onChange}
        onBlur={itemProps.reason.onBlur}
      />
    </Form>
  );
}

interface JumpToPageFormProps {
  currentPage: number;
  totalPages: number;
  onJump: (page: number) => void;
}

interface JumpFormValues {
  page: string;
}

/** Pushed form to jump directly to any page number in a topic or forum. */
export function JumpToPageForm({ currentPage, totalPages, onJump }: JumpToPageFormProps) {
  const { pop } = useNavigation();
  const maxPage = Math.max(1, totalPages);

  const { handleSubmit, itemProps } = useForm<JumpFormValues>({
    initialValues: {
      page: String(currentPage),
    },
    validation: {
      page: (value) => {
        const trimmed = value?.trim() ?? "";
        if (!/^\d+$/.test(trimmed)) {
          return "Enter a valid page number.";
        }
        const n = Number(trimmed);
        if (n < 1 || n > maxPage) {
          return `Page must be between 1 and ${maxPage}.`;
        }
        return undefined;
      },
    },
    onSubmit(values) {
      const target = Number(values.page.trim());
      onJump(target);
      pop();
    },
  });

  return (
    <Form
      navigationTitle="Jump to Page"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Go to Page" icon={Icon.ArrowRightCircle} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="page"
        title="Page Number"
        placeholder={`1 – ${maxPage}`}
        info={`Currently on page ${currentPage} of ${maxPage}.`}
        value={itemProps.page.value}
        error={itemProps.page.error}
        onChange={itemProps.page.onChange}
        onBlur={itemProps.page.onBlur}
      />
    </Form>
  );
}
