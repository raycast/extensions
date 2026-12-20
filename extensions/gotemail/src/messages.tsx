import {
  Action,
  ActionPanel,
  Color,
  Detail,
  Icon,
  Keyboard,
  List,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { change, Change, FullMessage, GotEmailError, Message, notFound, open, read, sender } from "./gotemail";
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
          title={error.message}
          actions={
            error.message === notFound ? (
              <ActionPanel>
                <Action.OpenInBrowser title="Get GotEmail" url="https://gotemail.net" />
              </ActionPanel>
            ) : undefined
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
  inDetail,
}: {
  message: Message;
  revalidate: () => void;
  inDetail?: boolean;
}) {
  const { push, pop } = useNavigation();
  async function apply(verb: Change, done: string) {
    const toast = await showToast({ style: Toast.Style.Animated, title: done.replace(/ed$/, "ing…") });
    try {
      const outcome = await change(verb, [message.id]);
      if (outcome.outcome === "approved" || outcome.outcome === "editing") {
        toast.style = Toast.Style.Success;
        toast.title = done;
      } else if (outcome.outcome === "waiting") {
        toast.style = Toast.Style.Success;
        toast.title = "Waiting for you in GotEmail";
      } else {
        toast.style = Toast.Style.Failure;
        toast.title = outcome.detail || "Not done";
      }
      if (inDetail && (verb === "archive" || verb === "spam" || verb === "delete")) pop();
      revalidate();
    } catch (error) {
      await showFailureToast(error, {
        title: error instanceof GotEmailError ? error.message : "GotEmail didn't do it",
      });
    }
  }
  return (
    <ActionPanel>
      <ActionPanel.Section>
        {!inDetail && (
          <Action
            title="Read Message"
            icon={Icon.Eye}
            onAction={() => push(<MessageDetail message={message} revalidate={revalidate} />)}
          />
        )}
        <Action
          title="Open in GotEmail"
          icon={Icon.AppWindow}
          onAction={() => open(message.id).catch(() => undefined)}
        />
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
  const { data, isLoading, error } = usePromise(read, [message.id]);
  return (
    <Detail
      isLoading={isLoading}
      navigationTitle={message.subject || "(no subject)"}
      markdown={error ? `**${error.message}**` : data ? markdown(data) : ""}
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
      actions={<MessageActions message={data ?? message} revalidate={revalidate} inDetail />}
    />
  );
}

/// The text as it came, kept from being read as Markdown.
function markdown(message: FullMessage): string {
  const text =
    message.text ?? "_GotEmail has not downloaded this message's text yet. Open it in GotEmail to download it._";
  const escaped = text.replace(/([\\`*_{}[\]()#+\-.!|>])/g, "\\$1");
  return `## ${message.subject || "(no subject)"}\n\n${escaped.replace(/\n/g, "  \n")}`;
}
