import { List, ActionPanel, Action, Icon, getPreferenceValues, closeMainWindow, Color } from "@raycast/api";
import useInterval from "@use-it/interval";
import React, { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { runAppleScript } from "@raycast/utils";
import { useMessages } from "./messages";
import { useAppleMail } from "./emails";
import { Message, MessageSource, Preferences, VerificationLink } from "./types";
import { formatDate, extractTextFromBinaryData } from "./utils";
import { GmailSession } from "./gmail-session";
import { GmailContext, GmailSetupActions, ManageGmailAction } from "./components/GmailAccounts";
import { linkId, resultsFor, selectedResult, sourceLabel } from "./results";

export default function Command() {
  const preferences = getPreferenceValues<Preferences>();
  const [gmail] = useState(() => new GmailSession(preferences));
  const state = useSyncExternalStore(gmail.subscribe, gmail.getSnapshot);
  const [searchText, setSearchText] = useState("");
  const [selection, setSelection] = useState<string>();
  const both = preferences.enabledSources === "both";
  const [source, setSource] = useState<MessageSource>(both ? preferences.defaultSource : "all");
  const appleEnabled = preferences.enabledSources !== "imessage" && !gmail.enabled;
  const messagesEnabled = preferences.enabledSources !== "email";
  const messages = useMessages({ searchText, searchType: "code", enabled: messagesEnabled });
  const mail = useAppleMail({ searchType: "code", enabled: appleEnabled });

  useEffect(() => {
    void gmail.start();
    return () => gmail.stop();
  }, [gmail]);

  // One clock per command. Each source controls its own in-flight requests.
  useInterval(() => {
    if (messagesEnabled) messages.revalidate();
    if (appleEnabled && mail.isInitialLoadComplete) mail.revalidate();
    gmail.tick();
  }, 1000);

  const results = useMemo(() => {
    const query = searchText.trim().toLowerCase();
    const emails = gmail.enabled ? state.messages : mail.data;
    const visible: Message[] = [];
    if (source !== "email") {
      for (const m of messages.data || []) {
        visible.push({ ...m, source: "imessage", displayText: extractTextFromBinaryData(m.text) });
      }
    }
    if (source !== "imessage") {
      for (const m of emails) {
        if (!query || [m.account, m.sender, m.displayText].some((s) => s?.toLowerCase().includes(query)))
          visible.push(m);
      }
    }
    return resultsFor(visible, preferences.enableVerificationLinks !== false);
  }, [source, searchText, messages.data, mail.data, state.messages, gmail, preferences.enableVerificationLinks]);
  const hasResults = results.codes.length > 0 || results.links.length > 0;
  const multiple = state.accounts.length > 1;
  const problem = state.accounts.find(
    (a) => a.status === "Reconnect" || a.status === "Check settings" || a.status === "Retrying"
  );
  const setup = gmail.enabled && !state.loading && (!state.hasClientId || !state.accounts.length);
  const loading =
    (appleEnabled && !mail.isInitialLoadComplete) ||
    state.loading ||
    state.accounts.some((a) => a.status === "Checking");
  const hint = state.failed
    ? "Could Not Load Gmail Accounts"
    : !state.hasClientId
    ? "Set Up Gmail"
    : "Add Gmail Account";
  const status = problem ? `${problem.email || "Gmail"} · ${problem.status}` : hint;
  if (messages.permissionView && !gmail.enabled) return messages.permissionView;
  const permission = source !== "email" && messages.permissionView;
  const selected =
    (selection === "gmail-status" && (setup || problem)) || (selection === "messages-permission" && permission)
      ? selection
      : selectedResult(results, selection);

  return (
    <GmailContext.Provider value={gmail}>
      <List
        isLoading={loading || state.busy}
        searchText={searchText}
        selectedItemId={selected}
        onSelectionChange={(id) => {
          if (id && id !== selected) setSelection(id);
        }}
        searchBarAccessory={
          both ? (
            <List.Dropdown
              tooltip="Filter by source"
              storeValue
              defaultValue={preferences.defaultSource}
              onChange={(value) => {
                setSource(value as MessageSource);
                setSelection(undefined);
              }}
            >
              <List.Dropdown.Item title="All Sources" value="all" />
              <List.Dropdown.Item title="iMessage" value="imessage" />
              <List.Dropdown.Item title="Email" value="email" />
            </List.Dropdown>
          ) : null
        }
        isShowingDetail={hasResults}
        onSearchTextChange={(value) => {
          setSearchText(value);
          setSelection(undefined);
        }}
      >
        {results.links.length > 0 && (
          <List.Section title="Verification Links">
            {results.links.map((link) => (
              <LinkItem key={linkId(link)} link={link} multiple={multiple} />
            ))}
          </List.Section>
        )}
        {results.codes.length > 0 && (
          <List.Section title="Authentication Codes">
            {results.codes.map(({ id, message, code }) => (
              <MessageItem key={id} id={id} message={message} code={code} multiple={multiple} />
            ))}
          </List.Section>
        )}
        {(hasResults || permission) && (setup || problem) && (
          <List.Section title="Gmail">
            <List.Item
              id="gmail-status"
              title={status}
              icon={problem ? { source: Icon.ExclamationMark, tintColor: Color.Orange } : Icon.AddPerson}
              actions={<GmailSetupActions session={gmail} />}
            />
          </List.Section>
        )}
        {permission && (
          <List.Item
            id="messages-permission"
            title="Set Up iMessage Access"
            icon={Icon.Lock}
            actions={
              <ActionPanel>
                <Action.Push title="Show iMessage Permissions" target={permission} />
                <ManageGmailAction />
              </ActionPanel>
            }
          />
        )}
        {!hasResults && !permission && (
          <List.EmptyView
            title={setup || problem ? status : loading ? "Loading emails..." : "No codes or links found"}
            description={
              state.failed
                ? "Try loading your Gmail accounts again."
                : setup && !state.hasClientId
                ? "Paste your Gmail OAuth Client ID in extension settings, then reopen this command."
                : setup
                ? "Choose a Google account in your browser. Repeat for each inbox."
                : problem
                ? "Open Manage Gmail Accounts to check this inbox."
                : loading
                ? "Initial email load in progress"
                : "Keeps refreshing every second"
            }
            icon={setup ? Icon.AddPerson : problem ? Icon.ExclamationMark : loading ? Icon.Clock : Icon.MagnifyingGlass}
            actions={gmail.enabled && !state.loading ? <GmailSetupActions session={gmail} /> : undefined}
          />
        )}
      </List>
    </GmailContext.Provider>
  );
}

function shortAccount(address?: string) {
  return address?.endsWith("@gmail.com") ? address.slice(0, -10) : address;
}

// Component for displaying verification links
const LinkItem = React.memo(({ link, multiple }: { link: VerificationLink; multiple: boolean }) => {
  // Different icons based on link type
  const icon =
    link.type === "verification"
      ? { source: Icon.CheckCircle, tintColor: Color.Green }
      : { source: Icon.Lock, tintColor: Color.Blue };

  // Extract hostname for display
  const hostname = new URL(link.url).hostname;
  const domain = hostname.replace(/^www\./, "");

  // Create a more descriptive title based on link type and domain
  const title = link.type === "verification" ? `Verify Email: ${domain}` : `Sign In: ${domain}`;

  return (
    <List.Item
      id={linkId(link)}
      icon={icon}
      title={title}
      subtitle={multiple && link.account ? shortAccount(link.account) : new Date(link.messageDate).toLocaleTimeString()}
      accessories={
        multiple && link.account
          ? undefined
          : [
              {
                text: link.source === "email" ? "Email" : "iMessage",
                icon: link.source === "email" ? Icon.Envelope : Icon.Message,
              },
            ]
      }
      detail={<LinkDetail link={link} multiple={multiple} />}
      actions={<LinkActions link={link} />}
    />
  );
});

function LinkDetail(props: { link: VerificationLink; multiple: boolean }) {
  return (
    <List.Item.Detail
      markdown={props.link.displayText}
      metadata={
        <List.Item.Detail.Metadata>
          <List.Item.Detail.Metadata.Label
            title="Type"
            text={props.link.type === "verification" ? "Verification Link" : "Sign In Link"}
          />
          <List.Item.Detail.Metadata.Label title="URL" text={props.link.url} />
          <List.Item.Detail.Metadata.Label title="From" text={props.link.sender} />
          <List.Item.Detail.Metadata.Label title="Date" text={formatDate(new Date(props.link.messageDate))} />
          <List.Item.Detail.Metadata.Label title="Source" text={sourceLabel(props.link, props.multiple)} />
        </List.Item.Detail.Metadata>
      }
    />
  );
}

function LinkActions(props: { link: VerificationLink }) {
  const actionTitle = props.link.type === "verification" ? "Verify Email" : "Sign In";

  return (
    <ActionPanel title="Action">
      <ActionPanel.Section>
        <Action.OpenInBrowser
          title={`${actionTitle} in Default Browser`}
          url={props.link.url}
          shortcut={{ modifiers: ["cmd"], key: "o" }}
        />
        <Action.CopyToClipboard
          title="Copy Link"
          content={props.link.url}
          shortcut={{ modifiers: ["cmd"], key: "c" }}
        />
      </ActionPanel.Section>
      <ActionPanel.Section>
        <Action.CopyToClipboard
          title="Copy Link and Message Details"
          content={`${props.link.url}\nFrom: ${props.link.sender}\nDate: ${formatDate(
            new Date(props.link.messageDate)
          )}\n\nMessage:\n${props.link.displayText}`}
          shortcut={{ modifiers: ["cmd", "shift"], key: "c" }}
        />
      </ActionPanel.Section>
      <ManageGmailAction />
    </ActionPanel>
  );
}

// Separate component for list items to prevent unnecessary re-renders
const MessageItem = React.memo(
  ({ message, code, id, multiple }: { multiple: boolean; message: Message; code: string; id: string }) => {
    return (
      <List.Item
        id={id}
        icon={message.source === "email" ? Icon.Envelope : Icon.Message}
        title={code}
        subtitle={multiple ? shortAccount(message.account) : undefined}
        detail={<Detail message={message} code={code} multiple={multiple} />}
        actions={<Actions message={message} code={code} />}
      />
    );
  }
);

function Detail(props: { message: Message; code: string; multiple: boolean }) {
  return (
    <List.Item.Detail
      markdown={props.message.displayText}
      metadata={
        <List.Item.Detail.Metadata>
          <List.Item.Detail.Metadata.Label title="Code" text={props.code} />
          <List.Item.Detail.Metadata.Label title="From" text={props.message.sender} />
          <List.Item.Detail.Metadata.Label title="Date" text={formatDate(new Date(props.message.message_date))} />
          <List.Item.Detail.Metadata.Label title="Source" text={sourceLabel(props.message, props.multiple)} />
        </List.Item.Detail.Metadata>
      }
    />
  );
}

function Actions(props: { message: Message; code: string }) {
  return (
    <ActionPanel title="Action">
      <ActionPanel.Section>
        <Action.Paste title="Paste Code" content={props.code} />
        <Action.CopyToClipboard title="Copy Code" content={props.code} shortcut={{ modifiers: ["cmd"], key: "c" }} />
        <TypeCode code={props.code} />
      </ActionPanel.Section>
      <ActionPanel.Section>
        <Action.CopyToClipboard
          content={props.message.displayText}
          title="Copy Message"
          shortcut={{ modifiers: ["cmd", "shift"], key: "c" }}
        />
        <Action.CopyToClipboard
          content={props.code + "\t" + props.message.displayText}
          title="Copy Code and Message"
          shortcut={{ modifiers: ["cmd", "opt"], key: "c" }}
        />
      </ActionPanel.Section>
      <ManageGmailAction />
    </ActionPanel>
  );
}

function TypeCode(props: { code: string }) {
  async function handleAction() {
    await closeMainWindow();
    await type(props.code);
  }

  return <Action title="Type Code" icon={Icon.Keyboard} onAction={handleAction} />;
}

async function type(text: string) {
  const script = `
    tell application "System Events"
      delay 0.3
      ${text
        .split("")
        .map(
          (char /*, i // Unused index */) => `
        delay 0.15
        keystroke "${char}"
      `
        )
        .join("")}
    end tell
  `;

  await runAppleScript(script);
}
