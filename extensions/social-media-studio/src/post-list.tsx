import {
  Action,
  ActionPanel,
  Alert,
  confirmAlert,
  Form,
  Icon,
  Keyboard,
  List,
  openExtensionPreferences,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { showFailureToast, useForm, usePromise } from "@raycast/utils";
import { useRef, useState } from "react";
import {
  APP_URL,
  listFailedPosts,
  listScheduledPosts,
  platformLabel,
  Post,
  retryPost,
  unschedulePost,
  updatePost,
} from "./api";
import { firstLine } from "./format";

const VIEWS = {
  scheduled: {
    load: listScheduledPosts,
    url: `${APP_URL}/posts?postStatus=SCHEDULED`,
    name: "scheduled posts",
    empty: "Create one with the Create Post command.",
    icon: Icon.Calendar,
  },
  failed: {
    load: listFailedPosts,
    url: `${APP_URL}/posts?postStatus=FAILED`,
    name: "failed posts",
    empty: "Every post went out.",
    icon: Icon.ExclamationMark,
  },
};

function when(value: string | null): string {
  if (!value) return "";
  return new Date(value).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

function EditPost({ post, onSaved }: { post: Post; onSaved: () => void }) {
  const { pop } = useNavigation();
  const saving = useRef(false);
  const scheduled = post.postStatus === "SCHEDULED";
  const { handleSubmit, itemProps } = useForm<{ text: string; scheduledAt: Date | null }>({
    initialValues: { text: post.text, scheduledAt: scheduled && post.scheduledAt ? new Date(post.scheduledAt) : null },
    async onSubmit({ text, scheduledAt }) {
      if (saving.current) return;
      saving.current = true;
      const toast = await showToast({ style: Toast.Style.Animated, title: "Saving post" });
      try {
        // The time goes along only when it changed: with a time, a failed post is scheduled again.
        const moved = scheduledAt && scheduledAt.getTime() !== new Date(post.scheduledAt ?? 0).getTime();
        await updatePost(post.id, { text, scheduledAt: moved ? scheduledAt : undefined });
        toast.style = Toast.Style.Success;
        toast.title = moved ? "Post scheduled" : "Post saved";
        onSaved();
        pop();
      } catch (error) {
        await toast.hide();
        await showFailureToast(error, { title: "Could not save the post" });
      } finally {
        saving.current = false;
      }
    },
    validation: {
      text: (value) => (value?.trim() ? undefined : "Write the post"),
      scheduledAt: (value) => {
        if (!value) return scheduled ? "Pick a time, or use Unschedule in the list" : undefined;
        return value.getTime() < Date.now() ? "Pick a time in the future" : undefined;
      },
    },
  });
  return (
    <Form
      navigationTitle={`Edit ${platformLabel(post.socialMedia)} Post`}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save Post" icon={Icon.Check} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextArea title="Post" placeholder="What do you want to share?" {...itemProps.text} />
      <Form.DatePicker
        title="Schedule"
        info={scheduled ? undefined : "Pick a time to schedule the post again. Empty saves the text only."}
        {...itemProps.scheduledAt}
      />
    </Form>
  );
}

export function PostList({ view }: { view: keyof typeof VIEWS }) {
  const { load, url, name, empty, icon } = VIEWS[view];
  const [searchText, setSearchText] = useState("");
  const {
    data: posts,
    isLoading,
    error,
    revalidate,
  } = usePromise(load, [], { failureToastOptions: { title: `Could not load ${name}` } });
  const busy = useRef(false);

  async function change(running: string, done: string, work: () => Promise<unknown>) {
    if (busy.current) return;
    busy.current = true;
    const toast = await showToast({ style: Toast.Style.Animated, title: running });
    try {
      await work();
      toast.style = Toast.Style.Success;
      toast.title = done;
      revalidate();
    } catch (error) {
      await toast.hide();
      await showFailureToast(error, { title: "Social media studio refused the change" });
    } finally {
      busy.current = false;
    }
  }

  async function unschedule(id: string) {
    const confirmed = await confirmAlert({
      title: "Unschedule this post?",
      message: "It comes off the schedule and is not published until you schedule it again.",
      primaryAction: { title: "Unschedule", style: Alert.ActionStyle.Destructive },
    });
    if (confirmed) await change("Unscheduling post", "Post unscheduled", () => unschedulePost(id));
  }

  async function retry(id: string) {
    const confirmed = await confirmAlert({
      title: "Publish this post again?",
      message: "If the reason says that the post may be out already, look at the account first.",
      primaryAction: { title: "Retry" },
    });
    if (confirmed) await change("Retrying post", "Post is publishing", () => retryPost(id));
  }

  const refresh = (
    <Action
      title="Refresh"
      icon={Icon.ArrowClockwise}
      shortcut={Keyboard.Shortcut.Common.Refresh}
      onAction={revalidate}
    />
  );

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={view === "failed" && Boolean(posts?.length)}
      filtering
      searchText={searchText}
      onSearchTextChange={setSearchText}
      searchBarPlaceholder={`Search ${name}`}
    >
      {error ? (
        <List.EmptyView
          icon={Icon.Warning}
          title={`Could not load ${name}`}
          description={`${error.message}\nCheck the API key in the extension preferences.`}
          actions={
            <ActionPanel>
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
              <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={revalidate} />
            </ActionPanel>
          }
        />
      ) : searchText.trim() && (posts ?? []).length > 0 ? (
        <List.EmptyView
          icon={Icon.MagnifyingGlass}
          title="No matching posts"
          description={`None of the ${name} matches your search.`}
          actions={
            <ActionPanel>
              <Action title="Clear Search" icon={Icon.XMarkCircle} onAction={() => setSearchText("")} />
              {refresh}
            </ActionPanel>
          }
        />
      ) : (
        <List.EmptyView
          icon={icon}
          title={`No ${name}`}
          description={empty}
          actions={
            <ActionPanel>
              <Action.OpenInBrowser url={url} />
              {refresh}
            </ActionPanel>
          }
        />
      )}
      {(error ? [] : (posts ?? [])).map((post) => (
        <List.Item
          key={post.id}
          icon={icon}
          title={firstLine(post.text) || "(no text)"}
          subtitle={platformLabel(post.socialMedia)}
          accessories={view === "failed" ? undefined : [{ text: when(post.scheduledAt) }]}
          keywords={[platformLabel(post.socialMedia), ...post.text.split(/\s+/).filter(Boolean)]}
          detail={
            <List.Item.Detail
              metadata={
                <List.Item.Detail.Metadata>
                  <List.Item.Detail.Metadata.Label title="Why" text={post.failureReason || "No reason was given."} />
                  <List.Item.Detail.Metadata.Separator />
                  <List.Item.Detail.Metadata.Label
                    title="Account"
                    text={[platformLabel(post.socialMedia), post.socialAccount?.accountName].filter(Boolean).join(": ")}
                  />
                  <List.Item.Detail.Metadata.Label title="Time" text={when(post.scheduledAt)} />
                  <List.Item.Detail.Metadata.Label title="Text" text={post.text || "(no text)"} />
                </List.Item.Detail.Metadata>
              }
            />
          }
          actions={
            <ActionPanel>
              {view === "failed" ? <Action title="Retry" icon={Icon.Redo} onAction={() => retry(post.id)} /> : null}
              <Action.Push
                title="Edit Post"
                icon={Icon.Pencil}
                shortcut={Keyboard.Shortcut.Common.Edit}
                target={<EditPost post={post} onSaved={revalidate} />}
              />
              <Action.OpenInBrowser url={url} />
              <Action.CopyToClipboard title="Copy Text" content={post.text} shortcut={Keyboard.Shortcut.Common.Copy} />
              {view === "scheduled" ? (
                <Action
                  title="Unschedule"
                  icon={Icon.XMarkCircle}
                  style={Action.Style.Destructive}
                  shortcut={Keyboard.Shortcut.Common.Remove}
                  onAction={() => unschedule(post.id)}
                />
              ) : null}
              {refresh}
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
