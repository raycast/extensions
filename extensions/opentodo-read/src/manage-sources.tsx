import { Action, ActionPanel, Color, Form, Icon, Keyboard, List, useNavigation } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import BrowseArticles from "./browse-articles";
import { changed, confirm, Empty, PreferencesAction, run, useSubmit } from "./components/common";
import { readApi } from "./connections";
import FollowSource from "./follow-source";
import type { Source } from "./lib/read";

const WEIGHTS = [
  { value: 2, title: "Much More" },
  { value: 1, title: "More" },
  { value: 0, title: "Normal" },
  { value: -1, title: "Less" },
  { value: -2, title: "Much Less" },
];

export default function ManageSources() {
  const { data, isLoading, error, revalidate } = usePromise(() => readApi().sources());
  const folders = [...new Set((data ?? []).map((source) => source.folder))].sort();
  const act = async (title: string, action: () => Promise<unknown>, done: string) => {
    if ((await run(title, action, done)).ok) revalidate();
  };
  const follow = (
    <Action.Push
      title="Follow Source"
      icon={Icon.Plus}
      shortcut={Keyboard.Shortcut.Common.New}
      target={<FollowSource />}
      onPop={revalidate}
    />
  );
  return (
    <List isLoading={isLoading} searchBarPlaceholder="Filter sources">
      <Empty error={error} title="No Sources">
        {follow}
      </Empty>
      {folders.map((folder) => (
        <List.Section key={folder} title={folder || "No Folder"}>
          {data
            ?.filter((source) => source.folder === folder)
            .map((source) => (
              <List.Item
                key={source.id}
                icon={
                  source.error
                    ? { source: Icon.Warning, tintColor: Color.Red }
                    : source.podcast
                      ? Icon.Microphone
                      : Icon.Rss
                }
                title={source.name}
                keywords={[source.folder, source.url]}
                accessories={[
                  ...(source.error ? [{ tag: { value: "Error", color: Color.Red }, tooltip: source.error }] : []),
                  ...(source.weight
                    ? [
                        {
                          tag: WEIGHTS.find((w) => w.value === source.weight)?.title ?? "",
                          tooltip: "Weight in your five",
                        },
                      ]
                    : []),
                  { text: `${source.opened30}/${source.articles30}`, tooltip: "Opened of arrived in 30 days" },
                  { icon: Icon.CircleFilled, text: String(source.unread), tooltip: "Unread" },
                ]}
                actions={
                  <ActionPanel>
                    <Action.Push
                      title="Show Articles"
                      icon={Icon.List}
                      target={<BrowseArticles place={`source:${source.id}`} title={source.name} />}
                      onPop={revalidate}
                    />
                    {/^https?:/i.test(source.siteUrl) && (
                      <Action.OpenInBrowser title="Open Site" url={source.siteUrl} />
                    )}
                    <Action.CopyToClipboard title="Copy Feed URL" content={source.url} />
                    <ActionPanel.Section>
                      <Action
                        title="Refresh"
                        icon={Icon.ArrowClockwise}
                        shortcut={Keyboard.Shortcut.Common.Refresh}
                        onAction={() => act("Fetching", () => readApi().refresh(source.id), "Fetched")}
                      />
                      <Action
                        title="Refresh All Sources"
                        icon={Icon.ArrowClockwise}
                        onAction={() => act("Fetching", () => readApi().refresh(), "All sources are being fetched")}
                      />
                      <Action
                        title="Mark All as Read"
                        icon={Icon.CheckCircle}
                        onAction={async () => {
                          // Before the question, so that what arrives while it is open stays unread.
                          const newest = await run("Checking", () => readApi().newestId(source.id), "Checked");
                          if (!newest.ok) return;
                          await newest.toast.hide();
                          const message = `All articles of ${source.name} that have arrived until now are marked as read.`;
                          if (!(await confirm("Mark all as read?", message, "Mark as Read"))) return;
                          await act("Marking", () => readApi().markSourceRead(source.id, newest.result), "All read");
                        }}
                      />
                    </ActionPanel.Section>
                    <ActionPanel.Section>
                      {follow}
                      <Action.Push
                        title="Rename or Move"
                        icon={Icon.Pencil}
                        shortcut={Keyboard.Shortcut.Common.Edit}
                        target={<SourceForm source={source} reload={revalidate} />}
                      />
                      <ActionPanel.Submenu title="Weight in Your Five" icon={Icon.Gauge}>
                        {WEIGHTS.map(({ value, title }) => (
                          <Action
                            key={value}
                            title={title}
                            icon={(source.weight ?? 0) === value ? Icon.Check : undefined}
                            onAction={() => act("Saving", () => readApi().weighSource(source.id, value), "Saved")}
                          />
                        ))}
                      </ActionPanel.Submenu>
                      <Action
                        title="Unfollow"
                        icon={Icon.Trash}
                        style={Action.Style.Destructive}
                        shortcut={Keyboard.Shortcut.Common.Remove}
                        onAction={async () => {
                          const message = "Its articles leave your lists. What you kept stays.";
                          if (!(await confirm(`Unfollow "${source.name}"?`, message, "Unfollow"))) return;
                          await act("Unfollowing", () => readApi().unfollow(source.id), "Unfollowed");
                        }}
                      />
                      <PreferencesAction />
                    </ActionPanel.Section>
                  </ActionPanel>
                }
              />
            ))}
        </List.Section>
      ))}
    </List>
  );
}

function SourceForm({ source, reload }: { source: Source; reload: () => unknown }) {
  const { pop } = useNavigation();
  const [busy, submit] = useSubmit();
  return (
    <Form
      isLoading={busy}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Save"
            onSubmit={(values: { name: string; folder: string }) =>
              submit(async () => {
                const save = () => readApi().changeSource(source.id, changed(values, source));
                if (!(await run("Saving", save, "Saved")).ok) return;
                reload();
                pop();
              })
            }
          />
        </ActionPanel>
      }
    >
      <Form.TextField id="name" title="Name" placeholder="Name of the source" defaultValue={source.name} />
      <Form.TextField id="folder" title="Folder" placeholder="News" defaultValue={source.folder} />
    </Form>
  );
}
