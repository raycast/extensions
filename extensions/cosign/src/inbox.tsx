import { failToast, onErrorToast } from "@chrismessina/raycast-kit";
import { useState } from "react";
import {
  Action,
  ActionPanel,
  Alert,
  Color,
  confirmAlert,
  Detail,
  Icon,
  Keyboard,
  List,
  open as openUrl,
  showToast,
  Toast,
} from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { PersonView } from "./components/entities";
import { ErrorActions, ErrorEmptyView } from "./components/error-view";
import { useDetailPane } from "./components/view-actions";
import {
  acceptNetworkRequest,
  archiveNetworkRequest,
  fetchConversations,
  fetchNetworkRequests,
  fetchThread,
  type PersonReference,
} from "./lib/api";
import { day } from "./lib/format";
import {
  absolute,
  connectionSentence,
  escapeMd,
  experienceTitle,
  OPEN_REQUESTS_URL,
  personIdFromPath,
  quote,
  threadMarkdown,
} from "./lib/inbox";
import { avatar, type MetaItem } from "./lib/meta";
import type { Conversation, NetworkRequest } from "./lib/types";

const profileAction = (person: PersonReference) => (
  <Action.Push title="Show Full Profile" icon={Icon.Person} target={<PersonView {...person} />} />
);

/**
 * A pushed thread. Reading it here does not mark it read on Cosign (`read_conversations` says so), so the inbox keeps
 * showing Cosign's own unread state after Back. Clearing it locally would show a state Cosign doesn't hold.
 */
function ThreadView({ conversation }: { conversation: Conversation }) {
  const { data, isLoading, error, revalidate } = useCachedPromise(fetchThread, [conversation.threadId], {
    onError: onErrorToast({ title: "Couldn't load conversation" }),
  });
  const { counterpart } = conversation;
  const body = data ? threadMarkdown(counterpart, data.page) : "";
  return (
    <Detail
      navigationTitle={counterpart.name}
      isLoading={isLoading}
      markdown={
        data
          ? `${body}${data.isDone ? "" : "\n\n---\n\n_Earlier messages are on Cosign._"}`
          : error
            ? "Couldn’t load this conversation."
            : "Loading conversation…"
      }
      actions={
        <ActionPanel>
          {error && !data ? <ErrorActions title="Couldn't load conversation" error={error} retry={revalidate} /> : null}
          <ConversationActions conversation={conversation} replyFirst />
        </ActionPanel>
      }
    />
  );
}

function ConversationActions({ conversation, replyFirst }: { conversation: Conversation; replyFirst?: boolean }) {
  const personIdentityId = personIdFromPath(conversation.counterpart.profileUrl);
  const reply = (
    <Action.OpenInBrowser key="reply" title="Reply on Cosign" icon={Icon.Reply} url={absolute(conversation.url)} />
  );
  return (
    <>
      {replyFirst ? (
        reply
      ) : (
        <Action.Push
          title="Read Conversation"
          icon={Icon.Message}
          target={<ThreadView conversation={conversation} />}
        />
      )}
      {replyFirst ? null : reply}
      {personIdentityId ? profileAction({ personIdentityId }) : null}
      <Action.CopyToClipboard title="Copy Conversation Link" content={absolute(conversation.url)} />
    </>
  );
}

/** Accept answers with the new chat; archive has no chat to open. */
type Chat = { threadId: string; url: string } | null;
type Settle = (requestId: string, pending: Promise<Chat>) => Promise<Chat>;

async function actOnRequest(
  request: NetworkRequest,
  verb: { progress: string; done: string; failed: string },
  run: () => Promise<Chat>,
  settle: Settle,
) {
  const toast = await showToast({ style: Toast.Style.Animated, title: verb.progress });
  try {
    const chat = await settle(request.id, run());
    toast.style = Toast.Style.Success;
    toast.title = verb.done;
    toast.message = request.display.name;
    if (chat) toast.primaryAction = { title: "Open Conversation", onAction: () => openUrl(absolute(chat.url)) };
  } catch (error) {
    failToast(toast, error, { title: verb.failed });
  }
}

function RequestActions({ request, settle }: { request: NetworkRequest; settle: Settle }) {
  const isPrivate = request.category === "private_introduction";
  return (
    <>
      <Action
        title="Accept Connection"
        icon={Icon.CheckCircle}
        style={isPrivate ? Action.Style.Destructive : undefined}
        onAction={async () => {
          const ok = await confirmAlert(
            isPrivate
              ? {
                  title: `Accept ${request.display.name} and Reveal Who You Are?`,
                  message:
                    "This is a private introduction. Accepting shows them your identity, and you can't undo that.",
                  primaryAction: { title: "Accept and Reveal", style: Alert.ActionStyle.Destructive },
                }
              : {
                  title: `Accept ${request.display.name}?`,
                  message: "They will be told you accepted, and you can message each other on Cosign.",
                  primaryAction: { title: "Accept" },
                },
          );
          if (!ok) return;
          await actOnRequest(
            request,
            { progress: "Accepting…", done: "Accepted", failed: "Couldn't accept request" },
            () => acceptNetworkRequest(request.id, isPrivate),
            settle,
          );
        }}
      />
      {request.display.kind === "person" ? profileAction({ profileUrl: request.display.path }) : null}
      <Action.OpenInBrowser title="Open on Cosign" url={absolute(request.display.path)} />
      <Action
        title="Archive Request"
        icon={Icon.Tray}
        shortcut={Keyboard.Shortcut.Common.Remove}
        style={Action.Style.Destructive}
        onAction={() =>
          actOnRequest(
            request,
            { progress: "Archiving…", done: "Archived", failed: "Couldn't archive request" },
            () => archiveNetworkRequest(request.id),
            settle,
          )
        }
      />
    </>
  );
}

function requestMarkdown({ display, message }: NetworkRequest): string {
  const jobs = display.experiences
    .map((e) => {
      const dates = [e.startDate, e.endDate].filter(Boolean).join(" – ");
      return `- ${escapeMd(experienceTitle(e))}${dates ? ` (${escapeMd(dates)})` : ""}`;
    })
    .join("\n");
  return [
    `# ${escapeMd(display.name)}`,
    display.tagline ? escapeMd(display.tagline) : "",
    message.trim() ? quote(message) : "",
    jobs ? `## Experience\n\n${jobs}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}

function requestMeta(r: NetworkRequest): MetaItem[] {
  const meta: MetaItem[] = [{ kind: "label", title: "Sent", text: day(r.sentAt) }];
  if (r.category === "private_introduction") meta.push({ kind: "label", title: "Type", text: "Private introduction" });
  return meta;
}

function conversationMeta(c: Conversation): MetaItem[] {
  const meta: MetaItem[] = [];
  if (c.unread) {
    meta.push({ kind: "label", title: "Status", icon: { source: Icon.Circle, tintColor: Color.Blue }, text: "Unread" });
  }
  meta.push({ kind: "label", title: "Last message", text: day(c.lastMessageAt) });
  const because = connectionSentence(c);
  if (because) meta.push({ kind: "label", title: "Connected because", text: because });
  const { cosignHandle, profileUrl } = c.counterpart;
  if (cosignHandle) {
    meta.push({ kind: "link", title: "Cosign", text: `@${cosignHandle}`, target: absolute(profileUrl ?? "") });
  }
  return meta;
}

export default function Command() {
  const conversations = useCachedPromise(fetchConversations, [], {
    keepPreviousData: true,
    onError: onErrorToast({ title: "Couldn't load conversations" }),
  });
  const requests = useCachedPromise(fetchNetworkRequests, [], {
    keepPreviousData: true,
    onError: onErrorToast({ title: "Couldn't load connection requests" }),
  });
  const { showDetail, viewSection, metadata } = useDetailPane("show-detail-inbox");
  // Requests already accepted or archived this session stay hidden even if an older read lands afterward.
  const [handled, setHandled] = useState<string[]>([]);
  const open = (requests.data?.page ?? []).filter((r) => !handled.includes(r.id));
  const threads = conversations.data ?? [];
  // More request pages exist than the extension follows; say so instead of presenting the list as complete.
  const requestsTruncated = requests.data?.isDone === false;
  const refresh = () => {
    conversations.revalidate();
    requests.revalidate();
  };
  const [focus, setFocus] = useState<string>();
  // Re-read only what changed: requests always; conversations only after Accept, which opens a chat. Then move the
  // selection to the new chat. Cosign stays the source of truth, so no local edit of the cache can go stale.
  const settle: Settle = async (requestId, pending) => {
    const chat = await pending;
    setHandled((ids) => [...ids, requestId]);
    requests.revalidate();
    if (chat) {
      setFocus(`thread:${chat.threadId}`);
      conversations.revalidate();
    }
    return chat;
  };
  const selectedItemId = focus && threads.some((c) => `thread:${c.threadId}` === focus) ? focus : undefined;
  const isLoading = conversations.isLoading || requests.isLoading;
  const failed = !open.length && !threads.length ? (conversations.error ?? requests.error) : undefined;

  const refreshAction = (
    <Action title="Refresh" icon={Icon.ArrowClockwise} shortcut={Keyboard.Shortcut.Common.Refresh} onAction={refresh} />
  );

  return (
    <List
      isLoading={isLoading}
      selectedItemId={selectedItemId}
      // Best effort: any selection change away from the new chat drops the target, so it can never pull the selection back.
      onSelectionChange={(id) => {
        if (selectedItemId && id !== selectedItemId) setFocus(undefined);
      }}
      isShowingDetail={showDetail && (open.length > 0 || threads.length > 0)}
      searchBarPlaceholder="Filter conversations and requests"
    >
      <List.Section title="Connection Requests" subtitle={open.length ? String(open.length) : undefined}>
        {open.map((r) => (
          <List.Item
            key={r.id}
            id={`request:${r.id}`}
            icon={avatar(r.display.imageUrl)}
            title={r.display.name}
            subtitle={showDetail ? undefined : (r.display.tagline ?? undefined)}
            keywords={r.display.tagline ? [r.display.tagline] : undefined}
            accessories={showDetail ? undefined : [{ date: new Date(r.sentAt), tooltip: "Sent" }]}
            detail={<List.Item.Detail markdown={requestMarkdown(r)} metadata={metadata(requestMeta(r))} />}
            actions={
              <ActionPanel>
                <RequestActions request={r} settle={settle} />
                {viewSection}
                <ActionPanel.Section>{refreshAction}</ActionPanel.Section>
              </ActionPanel>
            }
          />
        ))}
        {requestsTruncated ? (
          <List.Item
            id="more-requests"
            icon={Icon.Ellipsis}
            title="More requests on Cosign"
            actions={
              <ActionPanel>
                <Action.OpenInBrowser title="Open Cosign" url={OPEN_REQUESTS_URL} />
                {refreshAction}
              </ActionPanel>
            }
          />
        ) : null}
      </List.Section>
      <List.Section title="Conversations" subtitle={threads.length ? String(threads.length) : undefined}>
        {threads.map((c) => (
          <List.Item
            key={c.threadId}
            id={`thread:${c.threadId}`}
            icon={avatar(c.counterpart.imageUrl)}
            title={c.counterpart.name}
            subtitle={showDetail ? undefined : (c.lastMessagePreview ?? undefined)}
            keywords={[c.counterpart.cosignHandle ?? "", c.lastMessagePreview ?? ""].filter(Boolean)}
            accessories={
              showDetail
                ? undefined
                : [
                    ...(c.unread ? [{ icon: { source: Icon.Circle, tintColor: Color.Blue }, tooltip: "Unread" }] : []),
                    { date: new Date(c.lastMessageAt), tooltip: "Last message" },
                  ]
            }
            detail={
              <List.Item.Detail
                markdown={`${c.lastMessagePreview ? quote(c.lastMessagePreview) : "_No messages yet._"}\n\n_Press Enter to read the entire conversation._`}
                metadata={metadata(conversationMeta(c))}
              />
            }
            actions={
              <ActionPanel>
                <ConversationActions conversation={c} />
                {viewSection}
                <ActionPanel.Section>{refreshAction}</ActionPanel.Section>
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
      {!isLoading && !open.length && !threads.length && !requestsTruncated ? (
        failed ? (
          <ErrorEmptyView title="Couldn't load your inbox" error={failed} retry={refresh} />
        ) : (
          <List.EmptyView
            title="Nothing in your inbox"
            description="New messages and connection requests show up here."
            actions={<ActionPanel>{refreshAction}</ActionPanel>}
          />
        )
      ) : null}
    </List>
  );
}
