import {
  Action,
  ActionPanel,
  Alert,
  confirmAlert,
  Detail,
  Icon,
  LocalStorage,
  getPreferenceValues,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { useState } from "react";
import { browserUrl, Post, PostSummary, statusOf } from "./bear-api";
import { bear } from "./connection";
import { DeleteAction } from "./delete-action";
import { openEditDraft } from "./edit-draft";
import { PostEditor } from "./post-editor";

type Props = {
  post: PostSummary;
  onChanged?: () => void;
};

async function loadEditSession(post: Post | string) {
  const fullPost = typeof post === "string" ? await bear().post(post) : post;
  return openEditDraft(
    LocalStorage,
    getPreferenceValues<Preferences>().apiUrl,
    fullPost,
  );
}

export function DraftEditor({
  uid,
  onClose,
}: {
  uid: string;
  onClose: () => void;
}) {
  const { data: session } = usePromise(loadEditSession, [uid], {
    onError: async (error) => {
      await showFailureToast(error, { title: "Could Not Open Editor" });
      onClose();
    },
  });
  if (!session) return <Detail isLoading />;
  return <PostEditor session={session} onSaved={onClose} onDiscard={onClose} />;
}

export function EditPostAction({
  post,
  onChanged,
}: {
  post: PostSummary | Post;
  onChanged: () => void;
}) {
  const { pop, push } = useNavigation();
  async function edit() {
    try {
      const session = await loadEditSession(
        "content" in post ? post : post.uid,
      );
      push(
        <PostEditor
          session={session}
          onSaved={() => {
            pop();
            onChanged();
          }}
        />,
      );
    } catch (error) {
      await showFailureToast(error, { title: "Could Not Open Editor" });
    }
  }
  return <Action title="Edit Post" icon={Icon.Pencil} onAction={edit} />;
}

export function PostLinks({ post }: { post: PostSummary }) {
  const url = browserUrl(post);
  if (!url) return null;
  const preview = !post.publish;
  return (
    <>
      <Action.OpenInBrowser
        title={preview ? "Open Web Preview" : "Open Post in Browser"}
        url={url}
      />
      <Action.CopyToClipboard
        title={preview ? "Copy Draft Preview Link" : "Copy Post URL"}
        content={url}
        concealed={preview}
      />
    </>
  );
}

async function fetchPost(uid: string) {
  const post = await bear().post(uid);
  const { previewMarkdown } = await import("./preview-markdown");
  return { post, markdown: previewMarkdown(post.content, post.url) };
}

export function PostView({ post: summary, onChanged }: Props) {
  const { pop } = useNavigation();
  const { data, isLoading, error, revalidate } = usePromise(fetchPost, [
    summary.uid,
  ]);
  const [publishing, setPublishing] = useState(false);
  const post = data?.post;
  const current = post ?? summary;
  function refresh() {
    void revalidate();
    onChanged?.();
  }
  async function publish() {
    if (publishing || !post) return;
    if (
      !(await confirmAlert({
        title: "Publish Post?",
        message: post.title,
        primaryAction: { title: "Publish", style: Alert.ActionStyle.Default },
      }))
    )
      return;
    setPublishing(true);
    try {
      await bear().saveChanges(post, {
        publish: true,
        published_date: new Date().toISOString(),
      });
      await showToast({ style: Toast.Style.Success, title: "Post Published" });
      refresh();
    } catch (error) {
      await showFailureToast(error, { title: "Could Not Publish Post" });
    } finally {
      setPublishing(false);
    }
  }
  return (
    <Detail
      navigationTitle={current.title}
      markdown={
        error ? "Could not load this post. " + error.message : data?.markdown
      }
      isLoading={isLoading || publishing}
      metadata={
        post && (
          <Detail.Metadata>
            <Detail.Metadata.Label
              title="Type"
              text={post.is_page ? "Page" : "Post"}
            />
            <Detail.Metadata.Label
              title="Status"
              text={
                {
                  draft: "Draft",
                  published: "Published",
                  scheduled: "Scheduled",
                }[statusOf(post)]
              }
            />
            {post.slug && (
              <Detail.Metadata.Label title="Path" text={"/" + post.slug} />
            )}
            {post.published_date && (
              <Detail.Metadata.Label
                title="Publish Date"
                text={new Date(post.published_date).toLocaleString()}
              />
            )}
            {post.last_modified && (
              <Detail.Metadata.Label
                title="Last Updated"
                text={new Date(post.last_modified).toLocaleString()}
              />
            )}
            {post.tags.length > 0 && (
              <Detail.Metadata.TagList title="Tags">
                {post.tags.map((tag) => (
                  <Detail.Metadata.TagList.Item key={tag} text={tag} />
                ))}
              </Detail.Metadata.TagList>
            )}
            {post.lang && (
              <Detail.Metadata.Label title="Language" text={post.lang} />
            )}
          </Detail.Metadata>
        )
      }
      actions={
        <ActionPanel>
          {post && <EditPostAction post={post} onChanged={refresh} />}
          <PostLinks post={current} />
          {post && !post.publish && (
            <Action
              title="Publish Post…"
              icon={Icon.Upload}
              onAction={publish}
            />
          )}
          <Action
            title="Refresh Post"
            icon={Icon.RotateClockwise}
            onAction={revalidate}
          />
          {post && (
            <DeleteAction
              kind={post.is_page ? "Page" : "Post"}
              name={post.title}
              remove={() => bear().deletePost(post.uid)}
              onDeleted={() => {
                pop();
                onChanged?.();
              }}
            />
          )}
        </ActionPanel>
      }
    />
  );
}
