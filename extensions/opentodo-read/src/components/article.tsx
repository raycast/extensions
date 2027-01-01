import { Action, ActionPanel, Color, Detail, Form, Icon, Keyboard, List, useNavigation } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useState } from "react";
import { readApi } from "../connections";
import {
  articleMarkdown,
  escapeMarkdown,
  htmlToMarkdown,
  laterTime,
  minutesText,
  withoutPictures,
} from "../lib/format";
import { errorMessage } from "../lib/http";
import type { Article, Change } from "../lib/read";
import { confirm, Empty, PreferencesAction, run, shortcut, useSubmit } from "./common";

/** Shows an article's new state. A list loads again; an open article takes `now`, since loading would open it again. */
type Reload = (now?: Partial<Article>) => unknown;

const STATE: Record<string, { icon: Icon; color: Color; name: string }> = {
  new: { icon: Icon.CircleFilled, color: Color.Blue, name: "New" },
  started: { icon: Icon.CircleProgress50, color: Color.Orange, name: "Started" },
  read: { icon: Icon.CheckCircle, color: Color.SecondaryText, name: "Read" },
  skipped: { icon: Icon.Forward, color: Color.SecondaryText, name: "Skipped" },
};

/** The server remembers the time of a put-off article also after it was read. */
const isLater = (article: Article) => !!article.later && !article.read;

function stateOf(article: Article) {
  if (article.kept) return { icon: Icon.Bookmark, color: Color.Green, name: "Kept" };
  if (isLater(article)) return { icon: Icon.Clock, color: Color.Purple, name: "Later" };
  return STATE[article.state] ?? STATE[article.read ? "read" : "new"];
}

function length(article: Article): string | undefined {
  if (article.duration) return minutesText(article.duration / 60);
  return article.minutes ? minutesText(article.minutes) : undefined;
}

export function ArticleItem(props: { article: Article; reload: Reload; extra?: React.ReactNode }) {
  const { article } = props;
  const state = stateOf(article);
  const time = length(article);
  return (
    <List.Item
      id={String(article.id)}
      icon={{ value: { source: state.icon, tintColor: state.color }, tooltip: state.name }}
      title={article.title || article.url}
      subtitle={article.why}
      accessories={[
        ...(article.labels ?? []).slice(0, 2).map((label) => ({ tag: label })),
        { text: article.source },
        ...(time ? [{ icon: article.duration ? Icon.Headphones : undefined, text: time }] : []),
        { date: new Date(article.published), tooltip: new Date(article.published).toLocaleString() },
      ]}
      actions={
        <ActionPanel>
          <Action.Push
            title="Read Article"
            icon={Icon.Book}
            target={<ArticleDetail id={article.id} />}
            onPop={props.reload}
          />
          <ArticleActions article={article} reload={props.reload} />
          {props.extra}
        </ActionPanel>
      }
    />
  );
}

/** Changes one article, and offers to take the change back. Returns whether it worked. */
async function change(article: Article, what: Change, done: string, reload: Reload) {
  const outcome = await run("Updating article", () => readApi().change(article, what), done);
  if (!outcome.ok) return false;
  const { now, undo, undoDeletes } = outcome.result;
  const before = Object.fromEntries(Object.keys(now).map((key) => [key, article[key as keyof Article]]));
  if (undo) {
    outcome.toast.primaryAction = {
      title: "Undo",
      shortcut: shortcut("z"),
      onAction: async () => {
        const message = "Its copy in your memory is deleted, with any highlights and note, also those made elsewhere.";
        if (undoDeletes && !(await confirm(`Forget "${article.title}"?`, message, "Forget"))) return;
        if ((await run("Undoing", undo, "Undone")).ok) reload(before);
      },
    };
  }
  reload(now);
  return true;
}

function MarkAsRead({ article, reload }: { article: Article; reload: Reload }) {
  return (
    <Action
      title="Mark as Read"
      icon={Icon.CheckCircle}
      shortcut={shortcut("m")}
      onAction={() => change(article, { do: "read" }, "Read", reload)}
    />
  );
}

/** `opened`: the article is on the screen, where marking it as read is the first action already. */
export function ArticleActions(props: { article: Article; reload: Reload; opened?: boolean }) {
  const { article, reload, opened } = props;
  const { url } = article;
  const isWeb = /^https?:/i.test(url);
  const act = async (title: string, action: () => Promise<unknown>, done: string, now: Partial<Article> = {}) => {
    if ((await run(title, action, done)).ok) reload(now);
  };
  return (
    <>
      <ActionPanel.Section>
        {isWeb && <Action.OpenInBrowser title="Open Original" url={url} />}
        <Action.OpenInBrowser
          title="Open in OpenTodo Read"
          url={readApi().articleUrl(article.id)}
          shortcut={Keyboard.Shortcut.Common.OpenWith}
        />
      </ActionPanel.Section>
      <ActionPanel.Section title="Decide">
        {!article.read && !opened && <MarkAsRead article={article} reload={reload} />}
        {(article.read || article.state === "started") && (
          <Action
            title="Mark as Unread"
            icon={Icon.Circle}
            shortcut={shortcut("u")}
            onAction={() => change(article, { do: "new" }, "Unread", reload)}
          />
        )}
        <ActionPanel.Submenu title="Read Later" icon={Icon.Clock} shortcut={shortcut("l")}>
          {(["someday", "tomorrow", "weekend", "week"] as const).map((when) => (
            <Action
              key={when}
              title={{ someday: "Someday", tomorrow: "Tomorrow", weekend: "At the Weekend", week: "In a Week" }[when]}
              onAction={() => change(article, { do: "later", until: laterTime(when) }, "Put off", reload)}
            />
          ))}
          {isLater(article) && (
            <Action
              title="Take Back from Later"
              onAction={() =>
                act("Updating article", () => readApi().setArticle(article.id, { later: "" }), "Back", {
                  later: undefined,
                  state: "started",
                })
              }
            />
          )}
        </ActionPanel.Submenu>
        <Action
          title="Keep in Memory"
          icon={Icon.Bookmark}
          shortcut={shortcut("k", true)}
          onAction={() => change(article, { do: "keep" }, "Kept", reload)}
        />
        <Action
          title="Skip"
          icon={Icon.Forward}
          shortcut={shortcut("x", true)}
          onAction={() => change(article, { do: "skip" }, "Skipped", reload)}
        />
        <LabelMenu article={article} reload={reload} />
      </ActionPanel.Section>
      <ActionPanel.Section title="Your Five">
        <Action
          title="More Like This"
          icon={Icon.ThumbsUp}
          shortcut={shortcut("m", true)}
          onAction={() => act("Saving", () => readApi().feedback(article.id, true), "More like this")}
        />
        <Action
          title="Less Like This"
          icon={Icon.ThumbsDown}
          shortcut={shortcut("l", true)}
          onAction={() => act("Saving", () => readApi().feedback(article.id, false), "Less like this")}
        />
      </ActionPanel.Section>
      <ActionPanel.Section title="AI and Related">
        <Action.Push
          title="Summarize"
          icon={Icon.Stars}
          shortcut={shortcut("a", true)}
          target={<Generated article={article} kind="summary" />}
        />
        <Action.Push title="Translate" icon={Icon.Globe} target={<Generated article={article} kind="translation" />} />
        <Action.Push title="Show Similar Articles" icon={Icon.List} target={<Similar article={article} />} />
      </ActionPanel.Section>
      <ActionPanel.Section title="OpenTodo">
        <Action
          title="Send to OpenTodo"
          icon={Icon.Upload}
          onAction={() => run("Sending", () => readApi().sendToOpenTodo(article.id), "Sent to OpenTodo")}
        />
      </ActionPanel.Section>
      <ActionPanel.Section>
        <Action.CopyToClipboard title="Copy URL" content={url} shortcut={Keyboard.Shortcut.Common.Copy} />
        <Action.CopyToClipboard title="Copy as Markdown Link" content={`[${escapeMarkdown(article.title)}](${url})`} />
        <Action
          title="Reload"
          icon={Icon.ArrowClockwise}
          shortcut={Keyboard.Shortcut.Common.Refresh}
          onAction={() => reload()}
        />
        <PreferencesAction />
      </ActionPanel.Section>
    </>
  );
}

function LabelMenu({ article, reload }: { article: Article; reload: Reload }) {
  const [open, setOpen] = useState(false);
  const { data, isLoading } = usePromise(() => readApi().labels(), [], { execute: open });
  const labels = article.labels ?? [];
  return (
    <ActionPanel.Submenu title="Labels" icon={Icon.Tag} isLoading={isLoading} onOpen={() => setOpen(true)}>
      <Action.Push title="New Label…" icon={Icon.Plus} target={<LabelForm article={article} reload={reload} />} />
      {(data ?? []).map(({ label }) => {
        const has = labels.includes(label);
        return (
          <Action
            key={label}
            title={label}
            icon={has ? Icon.Check : Icon.Tag}
            onAction={() =>
              change(article, { do: has ? "unlabel" : "label", label }, has ? "Label removed" : "Label added", reload)
            }
          />
        );
      })}
    </ActionPanel.Submenu>
  );
}

function LabelForm({ article, reload }: { article: Article; reload: Reload }) {
  const { pop } = useNavigation();
  const [busy, submit] = useSubmit();
  return (
    <Form
      isLoading={busy}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Add Label"
            onSubmit={({ label }: { label: string }) =>
              submit(async () => {
                if (!label.trim()) return;
                if (await change(article, { do: "label", label: label.trim() }, "Label added", reload)) pop();
              })
            }
          />
        </ActionPanel>
      }
    >
      <Form.TextField id="label" title="Label" placeholder="to discuss" />
    </Form>
  );
}

export function ArticleDetail({ id }: { id: number }) {
  const { data, isLoading, error, revalidate, mutate } = usePromise((n: number) => readApi().article(n), [id]);
  const show = (now: Partial<Article>) =>
    mutate(undefined, {
      optimisticUpdate: (article) => ({ ...article, ...now }) as Article,
      shouldRevalidateAfter: false,
    });
  const reload: Reload = (now) => (now ? show(now) : revalidate());
  return (
    <Detail
      isLoading={isLoading}
      markdown={data ? articleMarkdown(data) : error ? `# Could Not Load\n\n${errorMessage(error)}` : ""}
      metadata={
        data && (
          <Detail.Metadata>
            <Detail.Metadata.Label title="Source" text={data.source} />
            {data.author && <Detail.Metadata.Label title="Author" text={data.author} />}
            <Detail.Metadata.Label title="Published" text={new Date(data.published).toLocaleString()} />
            {length(data) && <Detail.Metadata.Label title="Length" text={length(data)} />}
            <Detail.Metadata.Label title="State" text={stateOf(data).name} />
            {data.labels?.length > 0 && (
              <Detail.Metadata.TagList title="Labels">
                {data.labels.map((label) => (
                  <Detail.Metadata.TagList.Item key={label} text={label} />
                ))}
              </Detail.Metadata.TagList>
            )}
            {/^https?:/i.test(data.url) && <Detail.Metadata.Link title="Original" text="Open" target={data.url} />}
          </Detail.Metadata>
        )
      }
      actions={
        <ActionPanel>
          {data && (
            <>
              {!data.read && <MarkAsRead article={data} reload={reload} />}
              <ArticleActions article={data} reload={reload} opened />
              <Action
                title="Load Full Page"
                icon={Icon.Download}
                shortcut={shortcut("f")}
                onAction={async () => {
                  const outcome = await run("Loading the full page", () => readApi().fullPage(id), "Loaded");
                  if (outcome.ok) await show(outcome.result);
                }}
              />
            </>
          )}
          {!data && <PreferencesAction />}
        </ActionPanel>
      }
    />
  );
}

function Generated({ article, kind }: { article: Article; kind: "summary" | "translation" }) {
  const [progress, setProgress] = useState("");
  const { data, isLoading, error } = usePromise(
    async (id: number) => {
      if (kind === "summary")
        return `# ${escapeMarkdown(article.title)}\n\n${withoutPictures(await readApi().summary(id))}`;
      const answer = await readApi().translate(id, (done, total) => setProgress(` (${done} of ${total})`));
      const partly = answer.translated < answer.total ? "\n\n_Only a part could be translated._" : "";
      return `# ${escapeMarkdown(answer.title)}\n\n${htmlToMarkdown(answer.content)}${partly}`;
    },
    [article.id],
  );
  return (
    <Detail
      isLoading={isLoading}
      navigationTitle={kind === "summary" ? "Summary" : "Translation"}
      markdown={data ?? (error ? `# No Answer\n\n${errorMessage(error)}` : `Asking the AI of your server…${progress}`)}
      actions={
        data && (
          <ActionPanel>
            <Action.CopyToClipboard content={data} />
          </ActionPanel>
        )
      }
    />
  );
}

function Similar({ article }: { article: Article }) {
  const { data, isLoading, error, revalidate } = usePromise((id: number) => readApi().similar(id), [article.id]);
  return (
    <List
      isLoading={isLoading}
      navigationTitle={`Similar to ${article.title}`}
      searchBarPlaceholder="Filter similar articles"
    >
      <Empty error={error} title="No Similar Articles" />
      {data?.map((item) => (
        <ArticleItem key={item.id} article={item} reload={revalidate} />
      ))}
    </List>
  );
}
