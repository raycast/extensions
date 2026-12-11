import { Action, ActionPanel, Form, Icon, Toast, popToRoot, showToast } from "@raycast/api";
import { useState } from "react";
import { ApiError, createCapture } from "./lib/api";
import { signIn } from "./lib/oauth";
import { CAPTURE_KINDS, type CaptureKind } from "./lib/types";

interface CaptureFormValues {
  kind: CaptureKind;
  title: string;
  text: string;
  author: string;
  source: string;
  tags: string;
}

function isValidHttpUrl(raw: string): boolean {
  try {
    const url = new URL(raw.trim());
    return (url.protocol === "http:" || url.protocol === "https:") && url.hostname.length > 0;
  } catch {
    return false;
  }
}

export default function QuickCaptureCommand() {
  const [kind, setKind] = useState<CaptureKind>("Note");
  const [titleError, setTitleError] = useState<string | undefined>();
  const [textError, setTextError] = useState<string | undefined>();
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(values: CaptureFormValues) {
    const text = values.text.trim();
    const title = values.title.trim();

    if (values.kind === "Idea" && !title) {
      setTitleError("Give the idea a title.");
      return;
    }
    if (values.kind === "Link" && !isValidHttpUrl(text)) {
      setTextError("Enter a complete http:// or https:// link.");
      return;
    }
    if (!text && values.kind !== "Idea") {
      setTextError("Add something to keep.");
      return;
    }

    const tags = values.tags
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);

    setIsSubmitting(true);
    try {
      await createCapture({
        kind: values.kind,
        text,
        title: title || undefined,
        author: values.author.trim() || undefined,
        source: values.source.trim() || undefined,
        tags: tags.length > 0 ? tags : undefined,
      });

      await showToast({
        style: Toast.Style.Success,
        title: `Saved ${values.kind} to Captures`,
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
          title: "Couldn't save capture",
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
          <Action.SubmitForm title="Save Capture" icon={Icon.Check} onSubmit={handleSubmit} />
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
      <Form.Dropdown
        id="kind"
        title="Kind"
        value={kind}
        onChange={(value) => {
          setKind(value as CaptureKind);
          setTitleError(undefined);
          setTextError(undefined);
        }}
      >
        {CAPTURE_KINDS.map((option) => (
          <Form.Dropdown.Item key={option} value={option} title={option} />
        ))}
      </Form.Dropdown>

      {kind === "Idea" || kind === "Link" ? (
        <Form.TextField
          id="title"
          title="Title"
          placeholder={kind === "Idea" ? "Short title for this idea (required)" : "Optional description for this link"}
          error={titleError}
          onChange={() => setTitleError(undefined)}
        />
      ) : null}

      <Form.TextArea
        id="text"
        title={kind === "Link" ? "URL" : "Words"}
        placeholder={
          kind === "Link"
            ? "https://..."
            : kind === "Quote"
              ? "Paste the quote verbatim"
              : "Write what you want to keep"
        }
        error={textError}
        onChange={() => setTextError(undefined)}
      />

      <Form.TextField id="author" title="Author" placeholder="Optional author or creator" />
      <Form.TextField id="source" title="Source" placeholder="Optional book, article, or conversation" />
      <Form.TextField id="tags" title="Tags" placeholder="Comma-separated, e.g. focus, reading" />
    </Form>
  );
}
