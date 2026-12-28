import {
  Action,
  ActionPanel,
  Color,
  Detail,
  Icon,
  Keyboard,
  List,
  openExtensionPreferences,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { change, Change, FullMessage, Message, notFound, open, read, sender, taken } from "./gotemail";
import { ReplyForm } from "./reply-form";

/// A list of messages with GotEmail's actions, for Search Mail and Unread Mail.
export function MessageList(props: {
  messages: Message[] | undefined;
  isLoading: boolean;
  error?: Error;
  revalidate: () => void;
  searchText?: string;
  onSearchTextChange?: (text: string) => void;
  emptyTitle: string;
}) {
  const { messages, isLoading, error } = props;
  return (
    <List
      isLoading={isLoading}
      searchText={props.searchText}
      onSearchTextChange={props.onSearchTextChange}
      throttle
      searchBarPlaceholder={props.onSearchTextChange ? "Search words, from:address, label:Name" : "Filter"}
    >
      {error ? (
        <List.EmptyView
          icon={Icon.Warning}
          title={error.message === notFound ? "GotEmail isn't installed" : "Couldn't read your mail"}
          description={error.message}
          actions={
            <ActionPanel>
              {error.message === notFound && <Action.OpenInBrowser title="Get GotEmail" url="https://gotemail.net" />}
              <Action title="Retry" icon={Icon.ArrowClockwise} onAction={props.revalidate} />
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
            </ActionPanel>
          }
        />
      ) : (
        <List.EmptyView icon={Icon.Envelope} title={isLoading ? "Looking…" : props.emptyTitle} />
      )}
      {(messages ?? []).map((message) => (
        <MessageItem key={message.id} message={message} revalidate={props.revalidate} />
      ))}
    </List>
  );
}

function MessageItem({ message, revalidate }: { message: Message; revalidate: () => void }) {
  const date = new Date(message.date);
  const accessories: List.Item.Accessory[] = [];
  if (message.starred) accessories.push({ icon: { source: Icon.Star, tintColor: Color.Yellow } });
  if (message.has_attachments) accessories.push({ icon: Icon.Paperclip });
  accessories.push({ date, tooltip: date.toLocaleString() });
  return (
    <List.Item
      title={message.subject || "(no subject)"}
      subtitle={sender(message)}
      icon={message.unread ? { source: Icon.CircleFilled, tintColor: Color.Blue } : Icon.Envelope}
      keywords={[message.from.email, message.folder, ...message.labels]}
      accessories={accessories}
      actions={<MessageActions message={message} revalidate={revalidate} />}
    />
  );
}

export function MessageActions({
  message,
  revalidate,
  refresh,
}: {
  message: Message;
  /// Reads the list again.
  revalidate: () => void;
  /// In the reading view: reads the message again, so its actions follow what was just done.
  refresh?: () => void;
}) {
  const { push, pop } = useNavigation();
  async function apply(verb: Change, done: string) {
    const toast = await showToast({ style: Toast.Style.Animated, title: "Asking GotEmail…" });
    try {
      const outcome = await change(verb, [message.id]);
      if (!taken(outcome)) {
        // Turned down, failed or expired: nothing changed, so nothing closes or reloads.
        toast.style = Toast.Style.Failure;
        toast.title = outcome.outcome === "rejected" ? "Turned down in GotEmail" : outcome.detail || "Not done";
        return;
      }
      toast.style = Toast.Style.Success;
      if (outcome.outcome === "waiting") {
        toast.title = "Waiting for you in GotEmail";
        return;
      }
      toast.title = done;
      const leaves = verb === "archive" || verb === "spam" || verb === "delete";
      if (refresh && leaves) pop();
      else refresh?.();
      revalidate();
    } catch (error) {
      await toast.hide();
      await showFailureToast(error, { title: "GotEmail didn't do it" });
    }
  }
  async function show() {
    try {
      await open(message.id);
    } catch (error) {
      await showFailureToast(error, { title: "GotEmail didn't open the message" });
    }
  }
  return (
    <ActionPanel>
      <ActionPanel.Section>
        {!refresh && (
          <Action
            title="Read Message"
            icon={Icon.Eye}
            onAction={() => push(<MessageDetail message={message} revalidate={revalidate} />)}
          />
        )}
        <Action title="Open in GotEmail" icon={Icon.AppWindow} onAction={show} />
        <Action
          title="Reply"
          icon={Icon.Reply}
          shortcut={{ modifiers: ["cmd", "shift"], key: "r" }}
          onAction={() => push(<ReplyForm message={message} />)}
        />
      </ActionPanel.Section>
      <ActionPanel.Section>
        <Action
          title="Archive"
          icon={Icon.Tray}
          shortcut={{ modifiers: ["cmd", "shift"], key: "e" }}
          onAction={() => apply("archive", "Archived")}
        />
        {message.unread ? (
          <Action
            title="Mark as Read"
            icon={Icon.Circle}
            shortcut={{ modifiers: ["cmd", "shift"], key: "u" }}
            onAction={() => apply("mark-read", "Marked as read")}
          />
        ) : (
          <Action
            title="Mark as Unread"
            icon={Icon.CircleFilled}
            shortcut={{ modifiers: ["cmd", "shift"], key: "u" }}
            onAction={() => apply("mark-unread", "Marked as unread")}
          />
        )}
        {message.starred ? (
          <Action
            title="Unstar"
            icon={Icon.StarDisabled}
            shortcut={{ modifiers: ["cmd", "shift"], key: "l" }}
            onAction={() => apply("unstar", "Unstarred")}
          />
        ) : (
          <Action
            title="Star"
            icon={Icon.Star}
            shortcut={{ modifiers: ["cmd", "shift"], key: "l" }}
            onAction={() => apply("star", "Starred")}
          />
        )}
        {/* GotEmail's command line does not say whether a message is pinned: both are offered. */}
        <Action
          title="Pin"
          icon={Icon.Pin}
          shortcut={{ modifiers: ["cmd", "shift"], key: "p" }}
          onAction={() => apply("pin", "Pinned")}
        />
        <Action title="Unpin" icon={Icon.PinDisabled} onAction={() => apply("unpin", "Unpinned")} />
        <Action title="Move to Spam" icon={Icon.XMarkCircle} onAction={() => apply("spam", "Moved to Spam")} />
        <Action
          title="Delete"
          icon={Icon.Trash}
          style={Action.Style.Destructive}
          shortcut={Keyboard.Shortcut.Common.Remove}
          onAction={() => apply("delete", "Deleted")}
        />
      </ActionPanel.Section>
      <ActionPanel.Section>
        {message.link && (
          <Action.CopyToClipboard
            title="Copy Link to Message"
            content={message.link}
            shortcut={Keyboard.Shortcut.Common.CopyDeeplink}
          />
        )}
        <Action.CopyToClipboard title="Copy Sender's Address" content={message.from.email} />
      </ActionPanel.Section>
    </ActionPanel>
  );
}

/// A message whole, as GotEmail keeps it on this Mac.
function MessageDetail({ message, revalidate }: { message: Message; revalidate: () => void }) {
  const { data, isLoading, error, revalidate: refresh } = usePromise(read, [message.id]);
  return (
    <Detail
      isLoading={isLoading}
      navigationTitle={message.subject || "(no subject)"}
      markdown={error ? `**${literal(error.message)}**` : data ? markdown(data) : ""}
      metadata={
        data ? (
          <Detail.Metadata>
            <Detail.Metadata.Label title="From" text={`${data.from.name} <${data.from.email}>`} />
            <Detail.Metadata.Label title="To" text={data.to.map((to) => to.email).join(", ")} />
            {data.cc.length > 0 && <Detail.Metadata.Label title="Cc" text={data.cc.map((cc) => cc.email).join(", ")} />}
            <Detail.Metadata.Label title="Date" text={new Date(data.date).toLocaleString()} />
            <Detail.Metadata.Label title="Folder" text={data.folder} />
            {data.labels.length > 0 && (
              <Detail.Metadata.TagList title="Labels">
                {data.labels.map((label) => (
                  <Detail.Metadata.TagList.Item key={label} text={label} />
                ))}
              </Detail.Metadata.TagList>
            )}
            {data.attachments.length > 0 && (
              <Detail.Metadata.Label
                title="Attachments"
                text={data.attachments.map((file) => file.filename).join(", ")}
              />
            )}
          </Detail.Metadata>
        ) : undefined
      }
      actions={<MessageActions message={data ?? message} revalidate={revalidate} refresh={refresh} />}
    />
  );
}

/// Words from a mail, kept from being read as Markdown, HTML or LaTeX. The subject and the text
/// are the sender's: unescaped, an image written in either would be fetched when the message is
/// read, and tell the sender so (tried against a local server: none is). Brackets, parentheses
/// and full stops stay as they are: Raycast reads a backslash before ( or [ as the start of a
/// formula, and shows the backslashes inside a web address. A word joiner, which shows nothing,
/// parts the pairs that would make an image, a link or a numbered list.
const joiner = "\u2060";
const literal = (text: string) =>
  text
    .replace(/([\\`*_~<|$])/g, "\\$1")
    .replace(/\\\\(?=[()[\]])/g, `\\\\${joiner}`)
    .replace(/!\[/g, `!${joiner}[`)
    .replace(/\](?=[([:])/g, `]${joiner}`)
    .replace(/^([ \t]*)([#>+=-])/gm, "$1\\$2")
    .replace(/^([ \t]*\d+)(?=[.)])/gm, `$1${joiner}`)
    .replace(/^[ \t]+/gm, (space) => "\u00a0".repeat(space.replace(/\t/g, "    ").length));

/// The message as it came: its subject as the heading, its text line for line.
function markdown(message: FullMessage): string {
  const subject = literal((message.subject || "(no subject)").replace(/\s+/g, " ").trim());
  const text =
    message.text === null
      ? "_GotEmail has not downloaded this message's text yet. Open it in GotEmail to download it._"
      : literal(message.text).replace(/\n/g, "  \n");
  return `## ${subject}\n\n${text}`;
}
