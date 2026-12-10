import {
  Action,
  ActionPanel,
  Clipboard,
  Color,
  getPreferenceValues,
  Icon,
  Keyboard,
  List,
  showToast,
  Toast,
} from "@raycast/api";

import { InboxMessagesList } from "./components/inbox-messages";
import { MetrixEmptyView, runMetrixAction, SettingsActions, showMetrixErrorToast } from "./components/settings-actions";
import { useMetrixQuery } from "./hooks/use-metrix-query";
import { ACCOUNT_SETTINGS_URL } from "./lib/deeplinks";
import {
  type ConnectionPreferences,
  fetchInboxDetail,
  fetchInboxes,
  type InboxSummary,
  MetrixError,
  updateInboxPaused,
} from "./lib/metrix";
import { resolveListStatus } from "./lib/view-state";

const INBOX_EMPTY_COPY = {
  loadingTitle: "Loading Inboxes…",
  emptyTitle: "No Inboxes Created",
  emptyDescription: "Create a Plus Inbox in Metrix.Bar, then refresh this list.",
  noMatchTitle: "No Matching Inboxes",
  noMatchDescription: "Try another inbox name or email address.",
  fallbackErrorTitle: "Could Not Load Inboxes",
  fallbackErrorDescription: "Refresh inboxes and try again.",
};

function InboxActions({
  inbox,
  preferences,
  refresh,
}: {
  inbox: InboxSummary;
  preferences: ConnectionPreferences;
  refresh: () => void;
}) {
  async function handleCopyWebhookURL() {
    try {
      const webhookUrl = inbox.webhook_url ?? (await fetchInboxDetail(preferences, inbox.id)).webhook_url;
      if (!webhookUrl) {
        await showToast({
          style: Toast.Style.Failure,
          title: "Webhook Secret Not Cached on This Device",
          message: "Open Metrix.Bar to view or rotate this inbox's webhook secret.",
        });
        return;
      }
      await Clipboard.copy(webhookUrl, { concealed: true });
      await showToast({ style: Toast.Style.Success, title: "Copied Webhook URL", message: inbox.name });
    } catch (error) {
      await showMetrixErrorToast("Could Not Copy Webhook URL", error);
    }
  }

  const handleTogglePaused = () => {
    const nextPaused = !inbox.paused;
    return runMetrixAction({
      run: async () => {
        await updateInboxPaused(preferences, inbox.id, nextPaused);
      },
      successTitle: nextPaused ? "Inbox Paused" : "Inbox Resumed",
      successMessage: inbox.name,
      errorTitle: nextPaused ? "Could Not Pause Inbox" : "Could Not Resume Inbox",
      onSuccess: refresh,
    });
  };

  return (
    <ActionPanel>
      <ActionPanel.Section>
        <Action.Push
          title="View Messages"
          icon={Icon.Envelope}
          target={<InboxMessagesList inbox={inbox} preferences={preferences} />}
        />
        <Action.CopyToClipboard title="Copy Email Address" icon={Icon.CopyClipboard} content={inbox.address} />
        <Action
          title="Copy Webhook URL"
          icon={Icon.Link}
          shortcut={Keyboard.Shortcut.Common.Copy}
          onAction={handleCopyWebhookURL}
        />
        <Action
          title={inbox.paused ? "Resume Inbox" : "Pause Inbox"}
          icon={inbox.paused ? Icon.Play : Icon.Pause}
          shortcut={{ modifiers: ["cmd", "shift"], key: "p" }}
          onAction={handleTogglePaused}
        />
      </ActionPanel.Section>
      <ActionPanel.Section>
        <Action
          title="Refresh Inboxes"
          icon={Icon.ArrowClockwise}
          shortcut={Keyboard.Shortcut.Common.Refresh}
          onAction={refresh}
        />
        <SettingsActions />
      </ActionPanel.Section>
    </ActionPanel>
  );
}

export default function SearchInboxes() {
  const preferences = getPreferenceValues<Preferences>();
  const state = useMetrixQuery(fetchInboxes, preferences, []);
  const { data: inboxes = [], error, isLoading, revalidate } = state;

  const isAccountIssue = error instanceof MetrixError && (error.kind === "subscription" || error.kind === "account");

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search Plus inboxes by name or address…">
      <MetrixEmptyView
        status={resolveListStatus(state, inboxes.length)}
        copy={INBOX_EMPTY_COPY}
        icon={Icon.Envelope}
        actions={
          <ActionPanel>
            {isAccountIssue && (
              <Action.Open title="Open Account Settings" icon={Icon.Person} target={ACCOUNT_SETTINGS_URL} />
            )}
            <Action
              title="Refresh Inboxes"
              icon={Icon.ArrowClockwise}
              shortcut={Keyboard.Shortcut.Common.Refresh}
              onAction={revalidate}
            />
            <SettingsActions />
          </ActionPanel>
        }
      />
      {inboxes.map((inbox) => {
        const accessories: List.Item.Accessory[] = [];
        if (inbox.paused) {
          accessories.push({ tag: { value: "Paused", color: Color.Orange } });
        }
        accessories.push({
          text: `${inbox.message_count} ${inbox.message_count === 1 ? "message" : "messages"}`,
          tooltip: inbox.used_by.length > 0 ? `Bound to ${inbox.used_by.length} dashboard(s)` : undefined,
        });
        return (
          <List.Item
            key={inbox.id}
            id={inbox.id}
            title={inbox.name}
            subtitle={inbox.address}
            icon={inbox.paused ? Icon.Pause : Icon.Envelope}
            keywords={[inbox.id, inbox.address, inbox.auth.mode]}
            accessories={accessories}
            actions={<InboxActions inbox={inbox} preferences={preferences} refresh={revalidate} />}
          />
        );
      })}
    </List>
  );
}
