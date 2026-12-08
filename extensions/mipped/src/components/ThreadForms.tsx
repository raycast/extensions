import { useRef, useState } from "react";
import { Action, ActionPanel, Form, Icon, Toast, showToast, useNavigation } from "@raycast/api";
import { FormValidation, showFailureToast, useForm } from "@raycast/utils";
import { mippedClient } from "../lib/client";
import { getErrorDescription } from "../lib/errors";
import type { ForumPrefix, ThreadPoll } from "../lib/types";

interface JumpToPageFormProps {
  currentPage: number;
  totalPages: number;
  onJump: (page: number) => void;
}

export function JumpToPageForm({ currentPage, totalPages, onJump }: JumpToPageFormProps) {
  const { pop } = useNavigation();
  const submittingRef = useRef(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const { handleSubmit, itemProps } = useForm<{ page: string }>({
    initialValues: { page: String(currentPage) },
    validation: {
      page: (value) => {
        const trimmed = value?.trim() ?? "";
        if (!/^[1-9]\d*$/.test(trimmed)) {
          return `Enter a valid page number between 1 and ${totalPages}.`;
        }
        const num = Number(trimmed);
        if (num < 1 || num > totalPages) {
          return `Page number must be between 1 and ${totalPages}.`;
        }
        return undefined;
      },
    },
    onSubmit(values) {
      if (submittingRef.current) return;
      submittingRef.current = true;
      setIsSubmitting(true);
      try {
        onJump(Number(values.page.trim()));
        pop();
      } finally {
        submittingRef.current = false;
        setIsSubmitting(false);
      }
    },
  });

  return (
    <Form
      isLoading={isSubmitting}
      navigationTitle="Jump to Page"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Go to Page" icon={Icon.ArrowRight} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="page"
        title="Page Number"
        placeholder={`1 to ${totalPages}`}
        info={`Currently viewing page ${currentPage} of ${totalPages}.`}
        value={itemProps.page.value}
        error={itemProps.page.error}
        onChange={itemProps.page.onChange}
        onBlur={itemProps.page.onBlur}
      />
    </Form>
  );
}

interface ReplyThreadFormProps {
  threadRef: string | number;
  threadTitle: string;
  quotePost?: {
    postId: number;
    author: string;
    authorId?: number;
    text: string;
  };
  onReplied?: () => void;
}

export function ReplyThreadForm({ threadRef, threadTitle, quotePost, onReplied }: ReplyThreadFormProps) {
  const { pop } = useNavigation();
  const submittingRef = useRef(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const { handleSubmit, itemProps } = useForm<{ message: string }>({
    initialValues: { message: "" },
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
          title: "Posting Reply...",
        });
        await mippedClient.replyToThread(threadRef, values.message.trim(), quotePost);
        toast.style = Toast.Style.Success;
        toast.title = "Reply Posted";
        toast.message = threadTitle;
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
      navigationTitle={quotePost ? `Quote & Reply to ${quotePost.author}` : "Reply to Thread"}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Post Reply" icon={Icon.SpeechBubble} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Description title="Thread" text={threadTitle} />
      {quotePost && (
        <Form.Description
          title={`Quoting ${quotePost.author}`}
          text={quotePost.text.slice(0, 240) + (quotePost.text.length > 240 ? "…" : "")}
        />
      )}
      <Form.TextArea
        id="message"
        title="Message"
        placeholder="Write your reply (XenForo BBCode supported)..."
        value={itemProps.message.value}
        error={itemProps.message.error}
        onChange={itemProps.message.onChange}
        onBlur={itemProps.message.onBlur}
      />
    </Form>
  );
}

interface CreateThreadFormProps {
  forumRef: string | number;
  forumTitle: string;
  prefixes?: ForumPrefix[];
  onCreated?: () => void;
}

export function CreateThreadForm({ forumRef, forumTitle, prefixes = [], onCreated }: CreateThreadFormProps) {
  const { pop } = useNavigation();
  const submittingRef = useRef(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const { handleSubmit, itemProps } = useForm<{
    title: string;
    prefixId: string;
    tags: string;
    message: string;
  }>({
    initialValues: {
      title: "",
      prefixId: "0",
      tags: "",
      message: "",
    },
    validation: {
      title: FormValidation.Required,
      message: FormValidation.Required,
    },
    async onSubmit(values) {
      if (submittingRef.current) return;
      submittingRef.current = true;
      setIsSubmitting(true);

      try {
        const toast = await showToast({
          style: Toast.Style.Animated,
          title: "Creating Thread...",
        });
        const prefixNum = Number(values.prefixId);
        const tags = values.tags
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean);
        await mippedClient.createThread({
          forum: forumRef,
          title: values.title.trim(),
          message: values.message.trim(),
          ...(prefixNum > 0 ? { prefixId: prefixNum } : {}),
          ...(tags.length > 0 ? { tags } : {}),
        });
        toast.style = Toast.Style.Success;
        toast.title = "Thread Created";
        toast.message = values.title.trim();
        onCreated?.();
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
      navigationTitle={`New Thread in ${forumTitle}`}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Create Thread" icon={Icon.NewDocument} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Description title="Forum" text={forumTitle} />
      {prefixes.length > 0 && (
        <Form.Dropdown
          id="prefixId"
          title="Prefix"
          value={itemProps.prefixId.value}
          onChange={itemProps.prefixId.onChange}
        >
          <Form.Dropdown.Item value="0" title="No Prefix" />
          {prefixes.map((p, idx) => (
            <Form.Dropdown.Item key={`prefix-${p.id}-${idx}`} value={String(p.id)} title={p.title} />
          ))}
        </Form.Dropdown>
      )}
      <Form.TextField
        id="title"
        title="Title"
        placeholder="Enter thread title..."
        value={itemProps.title.value}
        error={itemProps.title.error}
        onChange={itemProps.title.onChange}
        onBlur={itemProps.title.onBlur}
      />
      <Form.TextArea
        id="message"
        title="Message"
        placeholder="Write the opening post (XenForo BBCode supported)..."
        value={itemProps.message.value}
        error={itemProps.message.error}
        onChange={itemProps.message.onChange}
        onBlur={itemProps.message.onBlur}
      />
      <Form.TextField
        id="tags"
        title="Tags (Optional)"
        placeholder="Comma-separated tags"
        value={itemProps.tags.value}
        onChange={itemProps.tags.onChange}
      />
    </Form>
  );
}

interface PollVoteFormProps {
  threadRef: string | number;
  poll: ThreadPoll;
  onVoted?: () => void;
}

export function PollVoteForm({ threadRef, poll, onVoted }: PollVoteFormProps) {
  const { pop } = useNavigation();
  const submittingRef = useRef(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const votableOptions = poll.options.filter((opt): opt is typeof opt & { id: number } => opt.id !== null);
  const isMultiple = Boolean(poll.multiple);

  const { handleSubmit, itemProps } = useForm<{ singleChoice: string; multiChoices: string[] }>({
    initialValues: {
      singleChoice: votableOptions[0] ? String(votableOptions[0].id) : "",
      multiChoices: [],
    },
    validation: {
      singleChoice: (val) => (!isMultiple && !val?.trim() ? "Select an option to vote." : undefined),
      multiChoices: (val) => (isMultiple && (!val || val.length === 0) ? "Select at least one option." : undefined),
    },
    async onSubmit(values) {
      if (submittingRef.current) return;
      submittingRef.current = true;
      setIsSubmitting(true);

      try {
        const ids = isMultiple
          ? values.multiChoices.map(Number).filter((n) => Number.isInteger(n) && n > 0)
          : [Number(values.singleChoice)].filter((n) => Number.isInteger(n) && n > 0);
        if (ids.length === 0) {
          throw new Error("Select a valid poll option.");
        }
        const toast = await showToast({ style: Toast.Style.Animated, title: "Submitting Poll Vote..." });
        await mippedClient.votePoll(threadRef, ids);
        toast.style = Toast.Style.Success;
        toast.title = "Poll Vote Submitted";
        onVoted?.();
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
      navigationTitle="Vote in Poll"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Submit Vote" icon={Icon.CheckCircle} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Description title="Poll Question" text={poll.question} />
      {isMultiple ? (
        <Form.TagPicker
          id="multiChoices"
          title="Choices"
          value={itemProps.multiChoices.value}
          error={itemProps.multiChoices.error}
          onChange={itemProps.multiChoices.onChange}
        >
          {votableOptions.map((opt, idx) => (
            <Form.TagPicker.Item key={`pollopt-${opt.id}-${idx}`} value={String(opt.id)} title={opt.text} />
          ))}
        </Form.TagPicker>
      ) : (
        <Form.Dropdown
          id="singleChoice"
          title="Choice"
          value={itemProps.singleChoice.value}
          error={itemProps.singleChoice.error}
          onChange={itemProps.singleChoice.onChange}
        >
          {votableOptions.map((opt, idx) => (
            <Form.Dropdown.Item key={`pollopt-${opt.id}-${idx}`} value={String(opt.id)} title={opt.text} />
          ))}
        </Form.Dropdown>
      )}
    </Form>
  );
}

interface BookmarkPostFormProps {
  postId: number;
  postPreview: string;
  onSaved?: () => void;
}

export function BookmarkPostForm({ postId, postPreview, onSaved }: BookmarkPostFormProps) {
  const { pop } = useNavigation();
  const submittingRef = useRef(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const { handleSubmit, itemProps } = useForm<{ note: string; labels: string }>({
    initialValues: { note: "", labels: "" },
    async onSubmit(values) {
      if (submittingRef.current) return;
      submittingRef.current = true;
      setIsSubmitting(true);
      try {
        const toast = await showToast({ style: Toast.Style.Animated, title: "Saving Bookmark..." });
        const labels = values.labels
          .split(",")
          .map((l) => l.trim())
          .filter(Boolean);
        await mippedClient.toggleBookmark(postId, "add", values.note.trim(), labels);
        toast.style = Toast.Style.Success;
        toast.title = "Post Bookmarked";
        toast.message = `Post #${postId}`;
        onSaved?.();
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
      navigationTitle={`Bookmark Post #${postId}`}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save Bookmark" icon={Icon.Bookmark} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Description title="Post Preview" text={postPreview} />
      <Form.TextField
        id="note"
        title="Note (Optional)"
        placeholder="Short reminder about this post..."
        value={itemProps.note.value}
        onChange={itemProps.note.onChange}
      />
      <Form.TextField
        id="labels"
        title="Labels (Optional)"
        placeholder="Comma-separated labels"
        value={itemProps.labels.value}
        onChange={itemProps.labels.onChange}
      />
    </Form>
  );
}
