import {
  Action,
  ActionPanel,
  Clipboard,
  Color,
  Form,
  Icon,
  Keyboard,
  List,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useMemo, useState } from "react";
import {
  API_KEY_URL,
  DASHBOARD_URL,
  describeError,
  INSTALL_COMMAND,
  listAliases,
  LOGIN_COMMAND,
  REPO_URL,
  toggleAlias,
  validateRecipient,
  writeToAlias,
  type AliasStateFilter,
} from "./lib/cli.ts";
import { showCliError } from "./lib/feedback.ts";
import type { Alias } from "./lib/types.ts";

function ReverseAliasForm({ alias }: { alias: Alias }) {
  const { pop } = useNavigation();
  const [recipient, setRecipient] = useState("");
  const [recipientError, setRecipientError] = useState<string | undefined>();
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit() {
    const err = validateRecipient(recipient);
    if (err) {
      setRecipientError(err);
      return;
    }
    setSubmitting(true);
    const toast = await showToast({ style: Toast.Style.Animated, title: "Getting reverse-alias..." });
    try {
      const { data, warnings } = await writeToAlias(alias.address, recipient);
      await Clipboard.copy(data.write_to);
      toast.style = Toast.Style.Success;
      toast.title = "Copied reverse-alias";
      toast.message =
        warnings.length > 0 ? warnings[0] : `Send from ${data.send_from.join(" or ")} to write as ${data.alias}.`;
      pop();
    } catch (error) {
      await toast.hide();
      await showCliError(error);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Form
      isLoading={submitting}
      navigationTitle={`Reverse Alias for ${alias.address}`}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Copy Reverse Alias" icon={Icon.Envelope} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Description title="From Alias" text={alias.address} />
      <Form.TextField
        id="recipient"
        title="Recipient Email"
        placeholder="support@example.net"
        value={recipient}
        error={recipientError}
        onChange={(value) => {
          setRecipient(value);
          if (recipientError) setRecipientError(undefined);
        }}
        info="SimpleLogin gives you a reverse-alias address to email from your forwarding mailbox."
      />
      {!alias.on && (
        <Form.Description title="Note" text="This alias is currently off, so SimpleLogin will block replies to it." />
      )}
    </Form>
  );
}

export default function Command() {
  const [stateFilter, setStateFilter] = useState<AliasStateFilter>("all");
  const { data, error, isLoading, revalidate } = usePromise(
    async () => {
      const result = await listAliases();
      return result.data.aliases;
    },
    [],
    {
      onError: (err) => {
        void showCliError(err);
      },
    },
  );

  const visibleAliases = useMemo(() => {
    const items = data ?? [];
    if (stateFilter === "on") return items.filter((item) => item.on);
    if (stateFilter === "off") return items.filter((item) => !item.on);
    return items;
  }, [data, stateFilter]);

  async function handleToggle(alias: Alias) {
    const nextEnabled = !alias.on;
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: `${nextEnabled ? "Turning on" : "Turning off"} ${alias.address}...`,
    });
    try {
      await toggleAlias(alias.address, nextEnabled);
      toast.style = Toast.Style.Success;
      toast.title = `${nextEnabled ? "Turned on" : "Turned off"} ${alias.address}`;
      revalidate();
    } catch (err) {
      await toast.hide();
      await showCliError(err);
    }
  }

  if (error) {
    const info = describeError(error);
    return (
      <List searchBarPlaceholder="Search aliases">
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title={info.title}
          description={info.message}
          actions={
            <ActionPanel>
              {info.kind === "not_installed" && (
                <>
                  <Action.CopyToClipboard title="Copy Install Command" content={INSTALL_COMMAND} />
                  <Action.OpenInBrowser title="Open Setup Guide" url={REPO_URL} />
                </>
              )}
              {info.kind === "auth" && (
                <>
                  <Action.CopyToClipboard title="Copy Login Command" content={LOGIN_COMMAND} />
                  <Action.OpenInBrowser title="Open SimpleLogin API Keys" url={API_KEY_URL} />
                </>
              )}
              <Action
                title="Try Again"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={revalidate}
              />
            </ActionPanel>
          }
        />
      </List>
    );
  }

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Search aliases by address, note, or mailbox"
      searchBarAccessory={
        <List.Dropdown
          tooltip="Filter by Status"
          value={stateFilter}
          onChange={(value) => setStateFilter(value as AliasStateFilter)}
        >
          <List.Dropdown.Item title="All Aliases" value="all" />
          <List.Dropdown.Item title="Active (On)" value="on" />
          <List.Dropdown.Item title="Disabled (Off)" value="off" />
        </List.Dropdown>
      }
    >
      {!isLoading && visibleAliases.length === 0 ? (
        <List.EmptyView
          icon={Icon.Envelope}
          title="No Aliases Found"
          description={
            stateFilter === "all" ? "Create an alias with the Create Alias command." : "Try changing the status filter."
          }
          actions={
            <ActionPanel>
              <Action
                title="Refresh"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={revalidate}
              />
              <Action.OpenInBrowser title="Open SimpleLogin Dashboard" url={DASHBOARD_URL} />
            </ActionPanel>
          }
        />
      ) : (
        visibleAliases.map((alias) => {
          const mailboxSummary = alias.forwards_to.join(", ");
          const subtitle = alias.note || alias.display_name || undefined;
          const keywords = [alias.note, alias.display_name, ...alias.forwards_to].filter(Boolean);
          return (
            <List.Item
              key={alias.address}
              icon={
                alias.on
                  ? { source: Icon.CheckCircle, tintColor: Color.Green }
                  : { source: Icon.MinusCircle, tintColor: Color.SecondaryText }
              }
              title={alias.address}
              subtitle={subtitle}
              keywords={keywords}
              accessories={[
                ...(mailboxSummary ? [{ text: mailboxSummary, tooltip: `Forwards to ${mailboxSummary}` }] : []),
                {
                  tag: {
                    value: alias.on ? "On" : "Off",
                    color: alias.on ? Color.Green : Color.SecondaryText,
                  },
                },
              ]}
              actions={
                <ActionPanel>
                  <ActionPanel.Section>
                    <Action.CopyToClipboard title="Copy Address" content={alias.address} />
                    <Action
                      title={alias.on ? "Turn off Alias" : "Turn on Alias"}
                      icon={alias.on ? Icon.Pause : Icon.Play}
                      shortcut={{ modifiers: ["cmd"], key: "t" }}
                      onAction={() => handleToggle(alias)}
                    />
                    <Action.Push
                      title="Copy Reverse Alias…"
                      icon={Icon.Envelope}
                      shortcut={{ modifiers: ["cmd", "shift"], key: "r" }}
                      target={<ReverseAliasForm alias={alias} />}
                    />
                  </ActionPanel.Section>
                  <ActionPanel.Section>
                    <Action.OpenInBrowser title="Open SimpleLogin Dashboard" url={DASHBOARD_URL} />
                    <Action
                      title="Refresh"
                      icon={Icon.ArrowClockwise}
                      shortcut={Keyboard.Shortcut.Common.Refresh}
                      onAction={revalidate}
                    />
                  </ActionPanel.Section>
                </ActionPanel>
              }
            />
          );
        })
      )}
    </List>
  );
}
