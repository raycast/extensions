import {
  Action,
  ActionPanel,
  Alert,
  confirmAlert,
  Form,
  Detail,
  Icon,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { FormValidation, showFailureToast, useForm } from "@raycast/utils";
import { useRef, useState } from "react";
import {
  imageMarkdown,
  PostStatus,
  Post,
  ResolveConflict,
  PostSummary,
  statusOf,
} from "./bear-api";
import { bear } from "./connection";
import { ImageLibrary } from "./image-library";
import type { DraftFields, EditDraft } from "./edit-draft";
import { publicationDateError, publicationFields } from "./publication";

const scheduleNotice =
  "Anyone with the direct link can read the post immediately. It appears in post lists and feeds at the scheduled time.";

export type EditorValues = {
  status: PostStatus;
  published_date: Date | null;
  title: string;
  content: string;
  tags: string;
  slug: string;
  kind: string;
  discoverable: boolean;
  alias: string;
  canonical_url: string;
  meta_description: string;
  meta_image: string;
  lang: string;
  class_name: string;
};

function editorValues(
  post?: Post,
  draft?: Partial<EditorValues> | DraftFields,
): EditorValues {
  const date =
    draft?.published_date === undefined
      ? post?.published_date
      : draft.published_date;
  return {
    title: draft?.title ?? post?.title ?? "",
    content: draft?.content ?? post?.content ?? "",
    tags: draft?.tags ?? post?.tags.join(", ") ?? "",
    slug: draft?.slug ?? post?.slug ?? "",
    kind: draft?.kind ?? (post?.is_page ? "page" : "post"),
    status: draft?.status ?? (post ? statusOf(post) : "draft"),
    published_date: date ? new Date(date) : null,
    discoverable: draft?.discoverable ?? post?.discoverable ?? false,
    alias: draft?.alias ?? post?.alias ?? "",
    canonical_url: draft?.canonical_url ?? post?.canonical_url ?? "",
    meta_description: draft?.meta_description ?? post?.meta_description ?? "",
    meta_image: draft?.meta_image ?? post?.meta_image ?? "",
    lang: draft?.lang ?? post?.lang ?? "",
    class_name: draft?.class_name ?? post?.class_name ?? "",
  };
}

export function PostEditor({
  session,
  draft: creationDraft,
  onSaved,
  onDiscard,
}: {
  session?: EditDraft;
  draft?: Partial<EditorValues>;
  onSaved: (saved: PostSummary) => void;
  onDiscard?: () => void;
}) {
  const { push, pop } = useNavigation();
  const post = session?.original;
  const draft = session?.restored ?? creationDraft;
  const reportedStorageFailure = useRef(false);
  function remember(fields: DraftFields) {
    void session?.change(fields).catch((error: unknown) => {
      if (reportedStorageFailure.current) return;
      reportedStorageFailure.current = true;
      void showFailureToast(error, { title: "Could Not Keep Local Edits" });
    });
  }
  const originalStatus = post ? statusOf(post) : "draft";
  const [saving, setSaving] = useState(false);
  const [initialValues] = useState(() => editorValues(post, draft));
  const {
    handleSubmit,
    itemProps,
    values,
    setValue,
    setValidationError,
    reset,
  } = useForm<EditorValues>({
    initialValues,
    onSubmit: save,
    validation: {
      title: (value) => {
        const title = value?.trim();
        if (!title) return "Enter a title.";
        if (Array.from(title).length > 200) return "Use up to 200 characters.";
      },
      kind: FormValidation.Required,
      published_date: (value): string | undefined =>
        publicationDateError(values.status, value ?? null),
    },
  });
  const { status, content } = values;
  // Nested edits also save changed fields to the article's local draft.
  function field<
    K extends Exclude<keyof EditorValues, "status" | "published_date">,
  >(id: K) {
    const props = itemProps[id];
    return {
      ...props,
      onChange(value: EditorValues[K]) {
        props.onChange?.(value);
        remember({ [id]: value });
      },
    };
  }
  const actions = {
    draft: post ? "Move to Draft" : "Save Draft",
    scheduled: "Schedule Post",
    published: "Publish Post",
  };
  const editing = post && originalStatus === status;
  const submitTitle = editing ? "Save Changes" : actions[status];

  function changeStatus(value: string) {
    if (value !== "draft" && value !== "published" && value !== "scheduled")
      return;
    setValue("status", value);
    setValidationError("published_date", undefined);
    const originalDate = post?.published_date
      ? new Date(post.published_date)
      : null;
    const nextDate = value === originalStatus ? originalDate : null;
    setValue("published_date", nextDate);
    remember({
      status: value,
      published_date: nextDate?.toISOString() ?? null,
    });
  }

  async function discard() {
    if (
      !session ||
      !(await confirmAlert({
        title: "Discard Local Edits?",
        message: session.original.title,
        primaryAction: {
          title: "Discard",
          style: Alert.ActionStyle.Destructive,
        },
      }))
    )
      return;
    try {
      await session.clear();
      (onDiscard ?? pop)();
    } catch (error) {
      await showFailureToast(error, { title: "Could Not Discard Edits" });
    }
  }

  const review: ResolveConflict = (keys, mine, remote) =>
    new Promise((resolve) => {
      function choose(version: "mine" | "bear") {
        resolve(version);
        pop();
      }
      const sections = keys.map((key) => {
        const show = (value: unknown) =>
          String(value ?? "(empty)")
            .split("\n")
            .map((line) => "    " + line)
            .join("\n");
        return `## ${key.replaceAll("_", " ")}\n\n**Your changes**\n\n${show(mine[key])}\n\n**Bear Blog**\n\n${show(remote[key])}`;
      });
      push(
        <Detail
          navigationTitle="Review Conflicting Changes"
          markdown={sections.join("\n\n")}
          actions={
            <ActionPanel>
              <Action
                title="Use Bear Blog Values"
                onAction={() => choose("bear")}
              />
              <Action title="Use My Values" onAction={() => choose("mine")} />
              <Action title="Continue Editing" onAction={pop} />
            </ActionPanel>
          }
        />,
        () => resolve(undefined),
      );
    });

  async function save(values: EditorValues) {
    if (saving) return false;
    const { status } = values;
    const title = values.title.trim();
    const publication = publicationFields(status, values.published_date, post);
    if (
      status !== originalStatus &&
      !(await confirmAlert({
        title: submitTitle + "?",
        message:
          status === "scheduled" ? title + "\n\n" + scheduleNotice : title,
        primaryAction: { title: submitTitle },
      }))
    )
      return false;
    setSaving(true);
    try {
      const fields = {
        ...publication,
        title,
        content: values.content,
        tags: values.tags
          .split(",")
          .map((tag) => tag.trim())
          .filter(Boolean),
        slug: values.slug.trim(),
        is_page: values.kind === "page",
        discoverable: values.discoverable,
        alias: values.alias.trim(),
        canonical_url: values.canonical_url.trim(),
        meta_description: values.meta_description,
        meta_image: values.meta_image.trim(),
        lang: values.lang.trim(),
        class_name: values.class_name.trim(),
      };
      const saved = post
        ? await bear().saveChanges(post, fields, review)
        : await bear().createPost(fields);
      if (!saved) return false;
      await session?.clear().catch((error: unknown) =>
        showFailureToast(error, {
          title: "Saved to Bear, Could Not Clear Local Edits",
        }),
      );
      const notices = {
        draft: "Draft Saved",
        scheduled: "Post Scheduled",
        published: "Post Published",
      };
      await showToast({
        style: Toast.Style.Success,
        title: post ? "Changes Saved" : notices[status],
      });
      if (!post) reset(editorValues());
      onSaved(saved);
      return true;
    } catch (error) {
      await showFailureToast(error, { title: "Could Not Save Post" });
      return false;
    } finally {
      setSaving(false);
    }
  }

  return (
    <Form
      enableDrafts={!post}
      navigationTitle={post ? "Edit Post" : undefined}
      isLoading={saving}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title={submitTitle}
            icon={Icon.Checkmark}
            onSubmit={handleSubmit}
          />
          <Action
            title="Insert Image…"
            icon={Icon.Image}
            shortcut={{
              macOS: { modifiers: ["cmd", "shift"], key: "i" },
              Windows: { modifiers: ["ctrl", "shift"], key: "i" },
            }}
            onAction={() =>
              push(
                <ImageLibrary
                  onInsert={(image) =>
                    field("content").onChange(
                      content
                        ? content.replace(/\n*$/, "\n\n") + imageMarkdown(image)
                        : imageMarkdown(image),
                    )
                  }
                />,
              )
            }
          />
          <Action
            title="Choose Social Image…"
            icon={Icon.Image}
            onAction={() =>
              push(
                <ImageLibrary
                  onInsert={(image) => field("meta_image").onChange(image.url)}
                  pickTitle="Use Social Image"
                />,
              )
            }
          />
          {session && (
            <Action
              title="Discard Local Edits…"
              icon={Icon.Trash}
              style={Action.Style.Destructive}
              onAction={discard}
            />
          )}
        </ActionPanel>
      }
    >
      <Form.TextField
        {...field("title")}
        title="Title"
        placeholder="A morning at Cathedral Lake"
        autoFocus
      />
      <Form.TextArea
        {...field("content")}
        title="Body"
        placeholder="Write in Markdown…"
        enableMarkdown
      />
      <Form.TextField
        {...field("tags")}
        title="Tags"
        placeholder="Separate tags with commas"
      />
      <Form.TextField
        {...field("slug")}
        title="URL Slug"
        placeholder="Generated from the title"
      />
      <Form.Dropdown {...field("kind")} title="Type">
        <Form.Dropdown.Item value="post" title="Post" />
        <Form.Dropdown.Item value="page" title="Page" />
      </Form.Dropdown>
      <Form.Dropdown
        id="status"
        title="Status"
        value={status}
        onChange={changeStatus}
      >
        <Form.Dropdown.Item value="draft" title="Draft" />
        <Form.Dropdown.Item value="published" title="Published" />
        <Form.Dropdown.Item value="scheduled" title="Scheduled" />
      </Form.Dropdown>
      {status === "scheduled" && (
        <Form.Description title="Visibility" text={scheduleNotice} />
      )}
      {status !== "draft" && (
        <Form.DatePicker
          {...itemProps.published_date}
          title={status === "scheduled" ? "Schedule For" : "Publish Date"}
          type={Form.DatePicker.Type.DateTime}
          onChange={(value) => {
            itemProps.published_date.onChange?.(value);
            remember({ published_date: value?.toISOString() ?? null });
          }}
        />
      )}
      <Form.Checkbox
        {...field("discoverable")}
        title="Discovery"
        label="Include in Bear’s discovery feed"
      />
      <Form.Separator />
      <Form.TextField
        {...field("meta_description")}
        title="Meta Description"
        placeholder="A short summary for search results"
      />
      <Form.TextField
        {...field("meta_image")}
        title="Social Image URL"
        placeholder="https://example.com/cover.jpg"
      />
      <Form.TextField
        {...field("canonical_url")}
        title="Canonical URL"
        placeholder="https://example.com/field-notes/"
      />
      <Form.TextField
        {...field("alias")}
        title="URL Alias"
        placeholder="Previous path"
      />
      <Form.TextField
        {...field("lang")}
        title="Language"
        placeholder="e.g. en or zh-CN"
      />
      <Form.TextField
        {...field("class_name")}
        title="CSS Class"
        placeholder="field-notes"
      />
    </Form>
  );
}
