import {
  Action,
  ActionPanel,
  Detail,
  Form,
  Icon,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { randomUUID } from "node:crypto";
import { useEffect, useMemo, useRef, useState } from "react";

import {
  ApiError,
  type CreateCommentPayload,
  createComment,
  describeActionError,
  type Emoji,
} from "../lib/api";
import { isAllowedAvatarUrl } from "../lib/avatars";
import {
  createEmojiLookup,
  loadEmojis,
  replaceEmojiShortcodes,
} from "../lib/emojis";
import { renderMarkdown } from "../lib/format";
import { UI } from "../lib/strings";

const MAX_COMMENT_LENGTH = 20_000;
const EMOJI_PLACEHOLDER_VALUE = "__select_emoji__";

export interface CommentReplyTarget {
  id: string;
  depth: number;
  floorLabel: string;
  authorName?: string;
  preview?: string;
  parentId?: string;
}

interface CommentFormProps {
  shortId: string;
  postTitle?: string;
  replyTarget?: CommentReplyTarget;
  popCount?: number;
  onCreated?: () => void | Promise<void>;
}

interface CommentFormValues {
  content: string;
}

function createIdempotencyKey(): string {
  return randomUUID().replace(/-/g, "");
}

function wait(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

function characterCount(value: string): number {
  return Array.from(value).length;
}

function appendToken(value: string, token: string): string {
  if (!value) return `${token} `;
  return /\s$/.test(value) ? `${value}${token} ` : `${value} ${token} `;
}

function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === "AbortError";
}

function buildReplyFields(
  target?: CommentReplyTarget,
): Pick<CreateCommentPayload, "parentId" | "replyCommentId" | "level"> {
  if (!target) return { level: 0 };

  const level = Math.min(target.depth + 1, 3);
  const parentId = target.depth >= 2 ? target.parentId : target.id;
  return {
    ...(parentId ? { parentId } : {}),
    replyCommentId: target.id,
    level,
  };
}

async function createCommentWithRetry(
  shortId: string,
  payload: CreateCommentPayload,
  idempotencyKey: string,
): Promise<unknown> {
  try {
    return await createComment(shortId, payload, idempotencyKey);
  } catch (error) {
    if (error instanceof ApiError && error.code === "idempotency_in_progress") {
      await wait(1_000);
      return createComment(shortId, payload, idempotencyKey);
    }
    throw error;
  }
}

function CommentPreview({
  content,
  emojis,
  replyTarget,
}: {
  content: string;
  emojis: Emoji[];
  replyTarget?: CommentReplyTarget;
}) {
  const { pop } = useNavigation();
  const targetLine = replyTarget
    ? `> ${UI.comments.replyTargetLabel(replyTarget.floorLabel, replyTarget.authorName)}\n\n`
    : "";
  const body = content.trim()
    ? renderMarkdown(content, emojis)
    : UI.comments.previewEmpty;

  return (
    <Detail
      navigationTitle={UI.comments.previewTitle}
      markdown={`${targetLine}${body}`}
      actions={
        <ActionPanel>
          <Action
            title={UI.comments.backToEdit}
            icon={Icon.ArrowLeft}
            onAction={pop}
          />
        </ActionPanel>
      }
    />
  );
}

export function CommentForm({
  shortId,
  postTitle,
  replyTarget,
  popCount = 1,
  onCreated,
}: CommentFormProps) {
  const { pop } = useNavigation();
  const [content, setContent] = useState("");
  const [contentError, setContentError] = useState<string>();
  const [emojis, setEmojis] = useState<Emoji[]>([]);
  const emojiLookup = useMemo(() => createEmojiLookup(emojis), [emojis]);
  const [isEmojisLoading, setIsEmojisLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const actionLock = useRef(false);
  const emojiDropdownRef = useRef<Form.Dropdown>(null);
  const submissionRef = useRef<{
    fingerprint: string;
    idempotencyKey: string;
  } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;
    setIsEmojisLoading(true);

    loadEmojis(controller.signal)
      .then((loaded) => {
        if (!cancelled) setEmojis(loaded);
      })
      .catch((error: unknown) => {
        if (cancelled || isAbortError(error)) return;
        void showFailureToast(error, {
          title: UI.comments.emojiLoadFailedTitle,
          message: UI.comments.emojiLoadFailedMessage,
        });
      })
      .finally(() => {
        if (!cancelled) setIsEmojisLoading(false);
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, []);

  const handleContentChange = (value: string) => {
    setContent(value);
    setContentError(undefined);
  };

  const appendEmoji = (emoji: Emoji) => {
    setContent((previous) => appendToken(previous, emoji.code));
    setContentError(undefined);
  };

  const handleEmojiChange = (value: string) => {
    if (value === EMOJI_PLACEHOLDER_VALUE) return;
    const emoji = emojis.find((item) => item.code === value);
    if (!emoji) return;
    appendEmoji(emoji);
    emojiDropdownRef.current?.reset();
  };

  const handleSubmit = async (values: CommentFormValues): Promise<boolean> => {
    if (actionLock.current) return false;

    const rawContent = String(values.content ?? content);
    if (!rawContent.trim()) {
      setContentError(UI.comments.contentRequired);
      return false;
    }
    if (characterCount(rawContent) > MAX_COMMENT_LENGTH) {
      setContentError(UI.comments.contentTooLong(MAX_COMMENT_LENGTH));
      return false;
    }

    const payload: CreateCommentPayload = {
      content: rawContent,
      ...buildReplyFields(replyTarget),
    };
    const fingerprint = JSON.stringify(payload);
    let submission = submissionRef.current;
    if (!submission || submission.fingerprint !== fingerprint) {
      submission = {
        fingerprint,
        idempotencyKey: createIdempotencyKey(),
      };
      submissionRef.current = submission;
    }

    actionLock.current = true;
    setIsSubmitting(true);
    let toast: Toast | undefined;

    try {
      toast = await showToast({
        style: Toast.Style.Animated,
        title: UI.comments.submitting,
      });
      await createCommentWithRetry(shortId, payload, submission.idempotencyKey);
      submissionRef.current = null;
      toast.style = Toast.Style.Success;
      toast.title = replyTarget
        ? UI.comments.replySuccess
        : UI.comments.commentSuccess;
      toast.message = undefined;
      void Promise.resolve(onCreated?.()).catch(() => undefined);
      const viewsToPop = Math.max(1, popCount);
      for (let step = 0; step < viewsToPop; step++) {
        pop();
      }
      return true;
    } catch (error) {
      if (
        error instanceof ApiError &&
        error.status >= 400 &&
        error.status < 500 &&
        error.code !== "idempotency_in_progress"
      ) {
        submissionRef.current = null;
      }
      const message = describeActionError(error);
      if (toast) {
        toast.style = Toast.Style.Failure;
        toast.title = UI.comments.submitFailedTitle;
        toast.message = message;
      } else {
        void showFailureToast(error, {
          title: UI.comments.submitFailedTitle,
          message,
        });
      }
      return false;
    } finally {
      actionLock.current = false;
      setIsSubmitting(false);
    }
  };

  const targetDescription = replyTarget
    ? UI.comments.replyTargetLabel(
        replyTarget.floorLabel,
        replyTarget.authorName,
      )
    : UI.comments.postTargetLabel(
        replaceEmojiShortcodes(postTitle?.trim() || shortId, emojiLookup),
      );

  return (
    <Form
      isLoading={isSubmitting}
      navigationTitle={
        replyTarget ? UI.comments.replyTitle : UI.comments.writeTitle
      }
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title={
              replyTarget ? UI.comments.submitReply : UI.comments.submitComment
            }
            icon={Icon.Pencil}
            onSubmit={handleSubmit}
          />
          <Action.Push
            title={UI.comments.preview}
            icon={Icon.Eye}
            target={
              <CommentPreview
                content={content}
                emojis={emojis}
                replyTarget={replyTarget}
              />
            }
          />
        </ActionPanel>
      }
    >
      <Form.Description
        title={UI.comments.targetLabel}
        text={targetDescription}
      />
      {replyTarget?.preview ? (
        <Form.Description
          title={UI.comments.replyContextLabel}
          text={replyTarget.preview}
        />
      ) : null}
      <Form.Dropdown
        id="emoji"
        ref={emojiDropdownRef}
        title={UI.comments.insertEmoji}
        placeholder={UI.comments.searchEmojiPlaceholder}
        defaultValue={EMOJI_PLACEHOLDER_VALUE}
        isLoading={isEmojisLoading}
        onChange={handleEmojiChange}
      >
        <Form.Dropdown.Item
          value={EMOJI_PLACEHOLDER_VALUE}
          title={UI.comments.chooseEmoji}
          icon={Icon.Emoji}
        />
        {emojis.map((emoji) => (
          <Form.Dropdown.Item
            key={emoji.id || emoji.code}
            value={emoji.code}
            title={`${emoji.code} · ${emoji.name}`}
            icon={
              isAllowedAvatarUrl(emoji.img_url)
                ? { source: emoji.img_url, fallback: Icon.Emoji }
                : Icon.Emoji
            }
            keywords={[
              emoji.code,
              emoji.name,
              ...(emoji.names ?? []),
              ...(emoji.keywords ?? []),
            ]}
          />
        ))}
      </Form.Dropdown>
      <Form.TextArea
        id="content"
        title={UI.comments.contentLabel}
        placeholder={UI.comments.contentPlaceholder}
        value={content}
        error={contentError}
        onChange={handleContentChange}
        enableMarkdown
        autoFocus
      />
      <Form.Description text={UI.comments.markdownHint} />
    </Form>
  );
}
