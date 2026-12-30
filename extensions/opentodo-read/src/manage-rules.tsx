import { Action, ActionPanel, Color, Form, Icon, Keyboard, List, open, useNavigation } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import BrowseArticles from "./browse-articles";
import { confirm, Empty, PreferencesAction, run, shortcut, useSubmit } from "./components/common";
import { readApi } from "./connections";
import type { Rule } from "./lib/read";

const describeRule = (rule: Rule) =>
  rule.when
    .map((w) => `${w.field}${w.not ? " not" : ""}: ${w.minutes ? `${w.minutes} min` : (w.values ?? []).join(", ")}`)
    .join(" and ") || "Every article";
const describeEffect = (rule: Rule) => rule.then.map((t) => (t.label ? `${t.do} ${t.label}` : t.do)).join(", ");

export default function ManageRules() {
  const { data, isLoading, error, revalidate } = usePromise(async () => {
    const [rules, mutes, watchers] = await Promise.all([readApi().rules(), readApi().mutes(), readApi().watchers()]);
    return { rules, mutes, watchers };
  });
  const act = async (title: string, action: () => Promise<unknown>, done: string) => {
    if ((await run(title, action, done)).ok) revalidate();
  };
  const remove = async (what: string, name: string, action: () => Promise<unknown>) => {
    if (await confirm(`Remove this ${what}?`, name, "Remove")) await act("Removing", action, "Removed");
  };
  // Second in each menu, so that ⌘⏎ never changes anything.
  const web = (
    <Action
      title="Open OpenTodo Read to Add a Rule"
      icon={Icon.Globe}
      onAction={() => run("Opening OpenTodo Read", async () => open(readApi().http.baseUrl), "Opened")}
    />
  );
  const create = (
    <ActionPanel.Section>
      <Action.Push
        title="Mute Subject"
        icon={Icon.SpeakerOff}
        shortcut={shortcut("m", true)}
        target={<MuteForm reload={revalidate} />}
      />
      <Action.Push
        title="Add Watcher"
        icon={Icon.Binoculars}
        shortcut={Keyboard.Shortcut.Common.New}
        target={<WatcherForm reload={revalidate} />}
      />
      <PreferencesAction />
    </ActionPanel.Section>
  );
  return (
    <List isLoading={isLoading} searchBarPlaceholder="Filter rules, mutes, and watchers">
      <Empty error={error} title="No Rules, Mutes, or Watchers">
        {create}
        {web}
      </Empty>
      <List.Section title="Watchers">
        {data?.watchers.map((watcher) => (
          <List.Item
            key={watcher.id}
            icon={Icon.Binoculars}
            title={watcher.name || watcher.words}
            subtitle={watcher.name ? watcher.words : undefined}
            accessories={[...(watcher.new > 0 ? [{ tag: { value: `${watcher.new} new`, color: Color.Blue } }] : [])]}
            actions={
              <ActionPanel>
                <Action.Push
                  title="Show Articles"
                  icon={Icon.List}
                  target={<BrowseArticles place={`watcher:${watcher.id}`} title={watcher.name || watcher.words} />}
                />
                {web}
                <Action
                  title="Mark as Seen"
                  icon={Icon.CheckCircle}
                  onAction={() => act("Marking", () => readApi().watcherSeen(watcher.id), "Seen")}
                />
                <Action
                  title="Remove Watcher"
                  icon={Icon.Trash}
                  style={Action.Style.Destructive}
                  shortcut={Keyboard.Shortcut.Common.Remove}
                  onAction={() => remove("watcher", watcher.words, () => readApi().removeWatcher(watcher.id))}
                />
                {create}
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
      <List.Section title="Mutes">
        {data?.mutes.map((mute) => (
          <List.Item
            key={mute.id}
            icon={Icon.SpeakerOff}
            title={mute.words}
            accessories={[
              { text: `${mute.hidden} hidden` },
              { text: mute.until ? `until ${new Date(mute.until).toLocaleDateString()}` : "always" },
            ]}
            actions={
              <ActionPanel>
                <Action
                  title="End Mute"
                  icon={Icon.SpeakerOn}
                  onAction={() => act("Ending", () => readApi().unmute(mute.id), "Mute ended")}
                />
                {web}
                {create}
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
      <List.Section title="Rules">
        {data?.rules.map((rule) => (
          <List.Item
            key={rule.id}
            icon={rule.paused ? Icon.Pause : Icon.Filter}
            title={describeRule(rule)}
            subtitle={describeEffect(rule)}
            accessories={[...(rule.paused ? [{ tag: "Paused" }] : []), { text: `${rule.hits} hits` }]}
            actions={
              <ActionPanel>
                <Action
                  title={rule.paused ? "Resume Rule" : "Pause Rule"}
                  icon={rule.paused ? Icon.Play : Icon.Pause}
                  onAction={() => act("Saving", () => readApi().pauseRule(rule.id, !rule.paused), "Saved")}
                />
                {web}
                <Action
                  title="Remove Rule"
                  icon={Icon.Trash}
                  style={Action.Style.Destructive}
                  shortcut={Keyboard.Shortcut.Common.Remove}
                  onAction={() => remove("rule", describeRule(rule), () => readApi().removeRule(rule.id))}
                />
                {create}
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
    </List>
  );
}

function MuteForm({ reload }: { reload: () => unknown }) {
  const { pop } = useNavigation();
  const [busy, submit] = useSubmit();
  return (
    <Form
      isLoading={busy}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Mute"
            onSubmit={({ words, length }: { words: string; length: string }) =>
              submit(async () => {
                const outcome = await run(
                  "Muting",
                  () => readApi().mute(words.trim(), length),
                  (r) => `${r.mute.hidden} hidden`,
                );
                if (!outcome.ok) return;
                reload();
                pop();
              })
            }
          />
        </ActionPanel>
      }
    >
      <Form.TextField id="words" title="Subject" placeholder='election or title:"cup final"' />
      <Form.Dropdown id="length" title="For" defaultValue="week">
        <Form.Dropdown.Item value="day" title="1 Day" />
        <Form.Dropdown.Item value="week" title="1 Week" />
        <Form.Dropdown.Item value="month" title="1 Month" />
        <Form.Dropdown.Item value="always" title="Always" />
      </Form.Dropdown>
    </Form>
  );
}

function WatcherForm({ reload }: { reload: () => unknown }) {
  const { pop } = useNavigation();
  const [busy, submit] = useSubmit();
  return (
    <Form
      isLoading={busy}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Add Watcher"
            onSubmit={({ words, name }: { words: string; name: string }) =>
              submit(async () => {
                const outcome = await run("Adding", () => readApi().watch(words.trim(), name.trim()), "Watcher added");
                if (!outcome.ok) return;
                reload();
                pop();
              })
            }
          />
        </ActionPanel>
      }
    >
      <Form.TextField id="words" title="Words" placeholder='"open source" -crypto' />
      <Form.TextField id="name" title="Name" placeholder="Optional" />
    </Form>
  );
}
