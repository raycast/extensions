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
import { showFailureToast } from "@raycast/utils";
import { useRef, useState } from "react";
import {
  imageMarkdown,
  PostStatus,
  ResolveConflict,
  PostSummary,
  statusOf,
} from "./bear-api";
import { bear } from "./connection";
import { ImageLibrary } from "./image-library";
import type { DraftFields, EditDraft } from "./edit-draft";
import { publicationFields } from "./publication";

const scheduleNotice =
  "Anyone with the direct link can read the post immediately. It appears in post lists and feeds at the scheduled time.";

export type EditorValues = {
  status: PostStatus;
  published_date?: Date;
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

export function PostEditor({
  session,
  draft: creationDraft,
  onSaved,
}: {
  session?: EditDraft;
  draft?: Partial<EditorValues>;
  onSaved: (saved: PostSummary) => void;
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
  const [status, setStatus] = useState<PostStatus>(
    draft?.status ?? originalStatus,
  );
  const [date, setDate] = useState<Date | null>(
    draft?.published_date !== undefined
      ? draft.published_date
        ? new Date(draft.published_date)
        : null
      : post?.published_date
        ? new Date(post.published_date)
        : null,
  );
  const [dateError, setDateError] = useState<string>();
  const [content, setContent] = useState(draft?.content ?? post?.content ?? "");
  const [shareImage, setShareImage] = useState(
    draft?.meta_image ?? post?.meta_image ?? "",
  );
  const [titleError, setTitleError] = useState<string>();
  const [saving, setSaving] = useState(false);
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
    setStatus(value);
    setDateError(undefined);
    const originalDate = post?.published_date
      ? new Date(post.published_date)
      : null;
    const nextDate = value === originalStatus ? originalDate : null;
    setDate(nextDate);
    remember({
      status: value,
      published_date: nextDate?.toISOString() ?? null,
    });
  }

  function changeContent(value: string) {
    setContent(value);
    remember({ content: value });
  }

  function changeShareImage(value: string) {
    setShareImage(value);
    remember({ meta_image: value });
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
      pop();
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
    if (saving) return;
    const title = values.title.trim();
    if (!title || Array.from(title).length > 200) {
      setTitleError(title ? "Use up to 200 characters." : "Enter a title.");
      return;
    }
    const publication = publicationFields(status, date, post);
    if (publication.error) {
      setDateError(publication.error);
      return;
    }
    if (
      status !== originalStatus &&
      !(await confirmAlert({
        title: submitTitle + "?",
        message:
          status === "scheduled" ? title + "\n\n" + scheduleNotice : title,
        primaryAction: { title: submitTitle },
      }))
    )
      return;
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
        meta_image: shareImage.trim(),
        lang: values.lang.trim(),
        class_name: values.class_name.trim(),
      };
      const saved = post
        ? await bear().saveChanges(post, fields, review)
        : await bear().createPost(fields);
      if (!saved) return;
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
      onSaved(saved);
    } catch (error) {
      await showFailureToast(error, { title: "Could Not Save Post" });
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
            onSubmit={save}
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
                    changeContent(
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
                  onInsert={(image) => changeShareImage(image.url)}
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
        id="title"
        title="Title"
        defaultValue={draft?.title ?? post?.title}
        autoFocus
        error={titleError}
        onChange={(title) => {
          setTitleError(undefined);
          remember({ title });
        }}
      />
      <Form.TextArea
        id="content"
        title="Body"
        placeholder="Write in Markdown…"
        enableMarkdown
        value={content}
        onChange={changeContent}
      />
      <Form.TextField
        id="tags"
        onChange={(tags) => remember({ tags })}
        title="Tags"
        defaultValue={draft?.tags ?? post?.tags.join(", ")}
        placeholder="Separate tags with commas"
      />
      <Form.TextField
        id="slug"
        onChange={(slug) => remember({ slug })}
        title="URL Slug"
        defaultValue={draft?.slug ?? post?.slug}
        placeholder="Generated from the title"
      />
      <Form.Dropdown
        id="kind"
        onChange={(kind) => remember({ kind })}
        title="Type"
        defaultValue={draft?.kind ?? (post?.is_page ? "page" : "post")}
      >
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
          id="published_date"
          title={status === "scheduled" ? "Schedule For" : "Publish Date"}
          type={Form.DatePicker.Type.DateTime}
          value={date}
          error={dateError}
          onChange={(value) => {
            setDate(value);
            remember({ published_date: value?.toISOString() ?? null });
            setDateError(undefined);
          }}
        />
      )}
      <Form.Checkbox
        id="discoverable"
        onChange={(discoverable) => remember({ discoverable })}
        title="Discovery"
        label="Include in Bear’s discovery feed"
        defaultValue={draft?.discoverable ?? post?.discoverable ?? false}
      />
      <Form.Separator />
      <Form.TextField
        id="meta_description"
        onChange={(meta_description) => remember({ meta_description })}
        title="Meta Description"
        defaultValue={draft?.meta_description ?? post?.meta_description}
      />
      <Form.TextField
        id="meta_image"
        title="Social Image URL"
        value={shareImage}
        onChange={changeShareImage}
      />
      <Form.TextField
        id="canonical_url"
        onChange={(canonical_url) => remember({ canonical_url })}
        title="Canonical URL"
        defaultValue={draft?.canonical_url ?? post?.canonical_url}
      />
      <Form.TextField
        id="alias"
        onChange={(alias) => remember({ alias })}
        title="URL Alias"
        defaultValue={draft?.alias ?? post?.alias}
        placeholder="Previous path"
      />
      <Form.TextField
        id="lang"
        onChange={(lang) => remember({ lang })}
        title="Language"
        defaultValue={draft?.lang ?? post?.lang}
        placeholder="e.g. en or zh-CN"
      />
      <Form.TextField
        id="class_name"
        onChange={(class_name) => remember({ class_name })}
        title="CSS Class"
        defaultValue={draft?.class_name ?? post?.class_name}
      />
    </Form>
  );
}
