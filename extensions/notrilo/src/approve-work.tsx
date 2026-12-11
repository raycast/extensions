import {
  Action,
  Keyboard,
  ActionPanel,
  Color,
  getPreferenceValues,
  Icon,
  List,
  open,
  showToast,
  Toast,
  openExtensionPreferences,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { approveAll, approveItem, NotriloError, verbFor, waitingWork, type WorkItem } from "./lib/api";
import { noteLink } from "./lib/links";

function detail(item: WorkItem): string {
  const fields = item.preview.fields.map((f) => `**${f.label}**\n\n${f.value}`).join("\n\n");
  const to = item.preview.recipients.length ? `**To**\n\n${item.preview.recipients.join(", ")}\n\n` : "";
  return `# ${item.title}\n\n${to}${fields}`;
}

export default function Command() {
  const prefs = getPreferenceValues<Preferences>();
  const { data, isLoading, revalidate, error } = usePromise(() => waitingWork(prefs), []);

  async function run(label: string, fn: () => Promise<unknown>) {
    const toast = await showToast({ style: Toast.Style.Animated, title: label });
    try {
      await fn();
      toast.style = Toast.Style.Success;
      toast.title = "Done";
      revalidate();
    } catch (e) {
      toast.style = Toast.Style.Failure;
      toast.title = "Not done";
      toast.message = e instanceof NotriloError ? e.message : "Something went wrong.";
    }
  }

  if (error) {
    return (
      <List>
        <List.EmptyView
          icon={Icon.Warning}
          title="Notrilo could not load your work"
          description={error instanceof NotriloError ? error.message : "Check your connection and try again."}
          actions={
            <ActionPanel>
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
            </ActionPanel>
          }
        />
      </List>
    );
  }

  return (
    <List isLoading={isLoading} isShowingDetail searchBarPlaceholder="Filter Waiting Work">
      {!isLoading && (data ?? []).length === 0 ? (
        <List.EmptyView
          icon={Icon.CheckCircle}
          title="Nothing waits for you"
          description="The work agreed in your meetings will show up here."
        />
      ) : (
        (data ?? []).map(({ meeting, items }) => (
          <List.Section key={meeting.id} title={meeting.title || "Meeting"} subtitle={`${items.length}`}>
            {items.map((item) => {
              const send = verbFor(item) === "send";
              return (
                <List.Item
                  key={item.id}
                  icon={send ? Icon.Envelope : Icon.Circle}
                  title={item.title}
                  accessories={[{ tag: { value: item.tool?.name ?? "Notrilo", color: Color.SecondaryText } }]}
                  detail={<List.Item.Detail markdown={detail(item)} />}
                  actions={
                    <ActionPanel>
                      <Action
                        title={send ? "Send" : "Approve"}
                        icon={Icon.Check}
                        onAction={() => run(send ? "Sending" : "Approving", () => approveItem(prefs, item))}
                      />
                      <Action
                        title="Approve All in This Meeting"
                        icon={Icon.CheckCircle}
                        shortcut={{ modifiers: ["cmd", "shift"], key: "a" }}
                        onAction={() => run("Approving all", () => approveAll(prefs, meeting.id))}
                      />
                      <Action
                        title="Open Meeting in Notrilo"
                        icon={Icon.AppWindow}
                        shortcut={Keyboard.Shortcut.Common.Open}
                        onAction={() => open(noteLink(meeting.id))}
                      />
                    </ActionPanel>
                  }
                />
              );
            })}
          </List.Section>
        ))
      )}
    </List>
  );
}
