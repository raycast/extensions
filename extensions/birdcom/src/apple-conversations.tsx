import { Action, ActionPanel, Detail, Icon, Keyboard, List, useNavigation } from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { birdRequest, withBird } from "./runtime/auth";
import { route } from "./runtime/catalog";
import { SendForm } from "./runtime/compose";
import { dashboardConversationUrl } from "./runtime/dashboard";
import { display, readPath } from "./runtime/forms";
import { useRows } from "./runtime/hooks";
import { conversationMarkdown, conversationTitle, formattedDate } from "./runtime/presentation";
import {
  APIResponse,
  channelIcons,
  ConnectionAction,
  needsCredentialRecovery,
  StatusMetadata,
  statusColor,
} from "./runtime/ui";
import { literal } from "./runtime/review";
import { MessageDetail } from "./runtime/messages";
import type { Values } from "./runtime/types";

export default withBird(function AppleConversations() {
  const { data = [], isLoading, error, pagination, revalidate, workspaceId } = useRows(route("amb.conversations.list"));
  const { push } = useNavigation();
  async function reply(record: Values) {
    try {
      const get = route("amb.conversations.get");
      const current = await birdRequest(get, {
        path: { [get.pathFields[0].name]: record.id },
      });
      const to = readPath(current, "recipient.opaque_user_id");
      if (current.status !== "open" || !to)
        throw new Error("The customer must have an open Apple Messages conversation before you can reply.");
      const businessGet = route("amb.business_accounts.get");
      const business = await birdRequest(businessGet, {
        path: { [businessGet.pathFields[0].name]: current.business_account_id },
      });
      if (!business.apple_business_id) throw new Error("This business has no Apple business identifier.");
      push(<SendForm channel="amb" initialValues={{ from: business.apple_business_id, to }} />);
    } catch (error) {
      await showFailureToast(error, { title: "Could Not Open Reply" });
    }
  }
  return (
    <List searchBarPlaceholder="Search loaded conversations…" isLoading={isLoading} pagination={pagination}>
      <List.EmptyView
        icon={channelIcons.amb}
        title={error ? "Could Not Load Conversations" : isLoading ? "Loading…" : "No Conversations Yet"}
        description={error?.message ?? "Customers start Apple Messages conversations before a business can reply."}
        actions={
          <ActionPanel>
            {needsCredentialRecovery(error) && <ConnectionAction onConnected={revalidate} />}
            {!error && (
              <Action.OpenInBrowser
                title="Open in Bird Dashboard"
                shortcut={Keyboard.Shortcut.Common.Open}
                url={dashboardConversationUrl(workspaceId)}
              />
            )}
            <Action
              title="Refresh"
              icon={Icon.ArrowClockwise}
              shortcut={Keyboard.Shortcut.Common.Refresh}
              onAction={revalidate}
            />
            {!needsCredentialRecovery(error) && <ConnectionAction onConnected={revalidate} />}
          </ActionPanel>
        }
      />
      {data.map(({ record }) => (
        <List.Item
          key={String(record.id)}
          title={conversationTitle(record)}
          keywords={[String(record.id), String(record.id).slice(-8)]}
          icon={channelIcons.amb}
          accessories={[
            {
              tag: {
                value: record.status === "open" ? "Open" : "Closed",
                color: statusColor(record.status),
              },
            },
            ...(Number(record.unread_count) > 0 ? [{ text: `${record.unread_count} unread`, icon: Icon.Dot }] : []),
          ]}
          actions={
            <ActionPanel>
              <Action.Push
                title="View Conversation"
                icon={Icon.Eye}
                target={<ConversationDetail record={record} workspaceId={workspaceId} onReply={reply} />}
              />
              {record.status === "open" && <Action title="Reply" icon={Icon.ArrowUp} onAction={() => reply(record)} />}
              <ActionPanel.Section>
                <Action
                  title="Refresh"
                  icon={Icon.ArrowClockwise}
                  shortcut={Keyboard.Shortcut.Common.Refresh}
                  onAction={revalidate}
                />
                <Action.CopyToClipboard
                  title="Copy Conversation ID"
                  shortcut={Keyboard.Shortcut.Common.Copy}
                  content={String(record.id)}
                />
                <Action.OpenInBrowser
                  title="Open in Bird Dashboard"
                  shortcut={Keyboard.Shortcut.Common.Open}
                  url={dashboardConversationUrl(workspaceId, record.id)}
                />
              </ActionPanel.Section>
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
});

function ConversationDetail({
  record,
  workspaceId,
  onReply,
}: {
  record: Values;
  workspaceId?: string;
  onReply: (record: Values) => Promise<void>;
}) {
  const operation = route("amb.conversations.get");
  const { data, error, isLoading, revalidate } = usePromise(
    (id: string) => birdRequest(operation, { path: { [operation.pathFields[0].name]: id } }),
    [String(record.id)],
  );
  const value = data ?? record;
  const lastMessage = readPath(value, "last_message.id");
  return (
    <Detail
      navigationTitle={conversationTitle(value)}
      isLoading={isLoading}
      markdown={error ? `# Could Not Load Conversation\n\n${literal(error.message)}` : conversationMarkdown(value)}
      metadata={
        !error && (
          <Detail.Metadata>
            <Detail.Metadata.Label title="Channel" text="Apple Messages" icon={channelIcons.amb} />
            <StatusMetadata value={value.status} />
            <StatusMetadata title="Inbox" value={value.inbox_status} />
            <Detail.Metadata.Separator />
            {readPath(value, "recipient.phone_number") != null && (
              <Detail.Metadata.Label title="Customer" text={display(readPath(value, "recipient.phone_number"))} />
            )}
            <Detail.Metadata.Label title="Unread" text={display(value.unread_count)} />
            {value.locale ? <Detail.Metadata.Label title="Language" text={display(value.locale)} /> : null}
            <Detail.Metadata.Label title="Updated" text={formattedDate(value.updated_at)} />
            <Detail.Metadata.Label title="Conversation ID" text={display(value.id)} />
          </Detail.Metadata>
        )
      }
      actions={
        <ActionPanel>
          {!error && value.status === "open" && (
            <Action title="Reply" icon={Icon.ArrowUp} onAction={() => onReply(value)} />
          )}
          {!error && lastMessage != null && (
            <Action.Push
              title="View Latest Message"
              icon={Icon.Message}
              target={
                <MessageDetail channel="amb" record={{ id: lastMessage }} templates={false} workspaceId={workspaceId} />
              }
            />
          )}
          {needsCredentialRecovery(error) && <ConnectionAction onConnected={revalidate} />}
          <Action
            title="Refresh"
            icon={Icon.ArrowClockwise}
            shortcut={Keyboard.Shortcut.Common.Refresh}
            onAction={revalidate}
          />
          {error && !needsCredentialRecovery(error) && <ConnectionAction onConnected={revalidate} />}
          <Action.OpenInBrowser
            title="Open in Bird Dashboard"
            shortcut={Keyboard.Shortcut.Common.Open}
            url={dashboardConversationUrl(workspaceId, value.id)}
          />
          <ActionPanel.Section>
            <Action.CopyToClipboard
              title="Copy Conversation ID"
              shortcut={Keyboard.Shortcut.Common.Copy}
              content={display(value.id)}
            />
            {!error && (
              <Action.Push title="View API Response" icon={Icon.Code} target={<APIResponse value={value} />} />
            )}
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}
