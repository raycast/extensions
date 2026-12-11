import { Action, ActionPanel, Form, Icon, Toast, popToRoot, showToast } from "@raycast/api";
import { showFailureToast, useForm } from "@raycast/utils";
import { useState } from "react";
import { ApiError, createCapture } from "./lib/api";
import { signIn } from "./lib/oauth";
import { CAPTURE_KINDS, type CaptureKind } from "./lib/types";

interface CaptureFormValues {
  kind: string;
  title?: string;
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
  const [isSubmitting, setIsSubmitting] = useState(false);

  const { handleSubmit, itemProps, values, setValidationError } = useForm<CaptureFormValues>({
    initialValues: {
      kind: "Note",
      title: "",
      text: "",
      author: "",
      source: "",
      tags: "",
    },
    validation: {
      title: (value) => {
        if (values.kind === "Idea" && !(value ?? "").trim()) {
          return "Give the idea a title.";
        }
      },
      text: (value) => {
        const trimmed = (value ?? "").trim();
        if (values.kind === "Link" && !isValidHttpUrl(trimmed)) {
          return "Enter a complete http:// or https:// link.";
        }
        if (!trimmed && values.kind !== "Idea") {
          return "Add something to keep.";
        }
      },
    },
    async onSubmit(formValues) {
      const kind = (formValues.kind || "Note") as CaptureKind;
      const text = (formValues.text ?? "").trim();
      const title = (formValues.title ?? "").trim();
      const author = (formValues.author ?? "").trim();
      const source = (formValues.source ?? "").trim();
      const tags = (formValues.tags ?? "")
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean);

      setIsSubmitting(true);
      const toast = await showToast({ style: Toast.Style.Animated, title: `Saving ${kind}...` });
      try {
        await createCapture({
          kind,
          text,
          title: title || undefined,
          author: author || undefined,
          source: source || undefined,
          tags: tags.length > 0 ? tags : undefined,
        });

        toast.style = Toast.Style.Success;
        toast.title = `Saved ${kind} to Captures`;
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
          await showFailureToast(error, { title: "Couldn't save capture" });
        }
      } finally {
        setIsSubmitting(false);
      }
    },
  });

  const kind = (values.kind || "Note") as CaptureKind;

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
      <Form.Dropdown
        title="Kind"
        {...itemProps.kind}
        onChange={(nextKind) => {
          itemProps.kind.onChange?.(nextKind);
          setValidationError("title", undefined);
          setValidationError("text", undefined);
        }}
      >
        {CAPTURE_KINDS.map((option) => (
          <Form.Dropdown.Item key={option} value={option} title={option} />
        ))}
      </Form.Dropdown>

      {kind === "Idea" || kind === "Link" ? (
        <Form.TextField
          title="Title"
          placeholder={kind === "Idea" ? "Short title for this idea (required)" : "Optional description for this link"}
          {...itemProps.title}
        />
      ) : null}

      <Form.TextArea
        title={kind === "Link" ? "URL" : "Words"}
        placeholder={
          kind === "Link"
            ? "https://..."
            : kind === "Quote"
              ? "Paste the quote verbatim"
              : "Write what you want to keep"
        }
        {...itemProps.text}
      />

      <Form.TextField title="Author" placeholder="Optional author or creator" {...itemProps.author} />
      <Form.TextField title="Source" placeholder="Optional book, article, or conversation" {...itemProps.source} />
      <Form.TextField title="Tags" placeholder="Comma-separated, e.g. focus, reading" {...itemProps.tags} />
    </Form>
  );
}
