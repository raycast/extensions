import {
  Action,
  ActionPanel,
  Alert,
  Color,
  confirmAlert,
  getPreferenceValues,
  Icon,
  Keyboard,
  List,
  showToast,
  Toast,
} from "@raycast/api";
import { getAvatarIcon, getFavicon, useCachedPromise, useCachedState } from "@raycast/utils";
import { useState } from "react";
import { changer, EmailSections, matches } from "./components/EmailList";
import { needsSetup, SetupNeeded, toastUnlessSetup } from "./components/SetupNeeded";
import * as bloop from "./lib/bloop";
import { longWhen, shortWhen } from "./lib/format";
import type { Subscription } from "./lib/types";

/** How often you open what they send, as a whole percentage. */
const openRate = (one: Subscription) => (one.emails > 0 ? Math.round((one.opened / one.emails) * 100) : 0);

/** Every newsletter and promotion sender, with how much you read them, and unsubscribe a keystroke away. */
export default function Subscriptions() {
  const [show, setShow] = useCachedState<"all" | "rarely">("subscriptions-show", "all");
  const { data, isLoading, error, revalidate, mutate } = useCachedPromise(
    (show: string) => bloop.listSubscriptions(show === "rarely"),
    [show],
    { keepPreviousData: true, onError: toastUnlessSetup("Couldn't load subscriptions", () => revalidate()) },
  );

  // Setup problems, and a failure with nothing to show, get a screen of their own rather than an empty list.
  if (needsSetup(error) || (error && !data)) {
    return <SetupNeeded error={error} onRetry={revalidate} title="Couldn't load subscriptions" />;
  }

  const subscriptions = data ?? [];
  const active = subscriptions.filter((one) => !one.unsubscribed);
  const gone = subscriptions.filter((one) => one.unsubscribed);

  async function unsubscribe(one: Subscription, alsoArchive: boolean) {
    const sure = await confirmAlert({
      title: `Unsubscribe from ${one.name || one.sender}?`,
      message: alsoArchive ? `And archive the ${one.in_inbox} in your Inbox.` : undefined,
      primaryAction: { title: "Unsubscribe", style: Alert.ActionStyle.Destructive },
    });
    if (!sure) return;
    const toast = await showToast({ style: Toast.Style.Animated, title: "Unsubscribing…" });
    try {
      const said = await mutate(bloop.unsubscribe(one.sender, alsoArchive), {
        optimisticUpdate: (list) =>
          (list ?? []).map((other) =>
            other.sender === one.sender
              ? { ...other, unsubscribed: true, in_inbox: alsoArchive ? 0 : other.in_inbox }
              : other,
          ),
      });
      // Bloop says what it did: unsubscribed, or opened their page or an email for you to finish.
      toast.style = Toast.Style.Success;
      toast.title = said;
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = "Couldn't unsubscribe";
      toast.message = error instanceof Error ? error.message : String(error);
    }
  }

  const item = (one: Subscription) => {
    const rate = openRate(one);
    const domain = one.sender.split("@")[1];
    return (
      <List.Item
        key={one.sender}
        icon={
          domain ? getFavicon(`https://${domain}`, { fallback: getAvatarIcon(one.name || one.sender) }) : Icon.Envelope
        }
        title={one.name || one.sender}
        subtitle={one.name ? one.sender : undefined}
        keywords={[one.sender]}
        accessories={[
          ...(one.unsubscribed ? [{ tag: { value: "Unsubscribed", color: Color.SecondaryText } }] : []),
          {
            tag: { value: `${rate}% opened`, color: rate < 10 ? Color.Red : rate < 40 ? Color.Orange : Color.Green },
            tooltip: `You opened ${one.opened} of ${one.emails} emails`,
          },
          {
            text: `${one.emails}`,
            icon: Icon.Envelope,
            tooltip: `${one.emails} emails, ${one.in_inbox} in your Inbox`,
          },
          { text: shortWhen(one.last_email), tooltip: `Last email ${longWhen(one.last_email)}` },
        ]}
        actions={
          <ActionPanel title={one.name || one.sender}>
            <Action.Push
              title="Show Their Emails"
              icon={Icon.List}
              target={<SenderEmails sender={one.sender} name={one.name || one.sender} />}
            />
            {!one.unsubscribed && (
              <>
                <Action
                  title="Unsubscribe"
                  icon={Icon.BellDisabled}
                  style={Action.Style.Destructive}
                  shortcut={{ modifiers: ["cmd"], key: "u" }}
                  onAction={() => unsubscribe(one, false)}
                />
                {one.in_inbox > 0 && (
                  <Action
                    title={`Unsubscribe and Archive ${one.in_inbox}`}
                    icon={Icon.Tray}
                    style={Action.Style.Destructive}
                    shortcut={{ modifiers: ["cmd", "shift"], key: "u" }}
                    onAction={() => unsubscribe(one, true)}
                  />
                )}
              </>
            )}
            <Action.CopyToClipboard
              title="Copy Sender Address"
              content={one.sender}
              shortcut={Keyboard.Shortcut.Common.Copy}
            />
            <Action
              title={show === "rarely" ? "Show All Subscriptions" : "Show Rarely Opened"}
              icon={Icon.Filter}
              shortcut={{ modifiers: ["cmd", "opt"], key: "r" }}
              onAction={() => setShow(show === "rarely" ? "all" : "rarely")}
            />
          </ActionPanel>
        }
      />
    );
  };

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Filter senders…"
      searchBarAccessory={
        <List.Dropdown tooltip="Show" value={show} onChange={(value) => setShow(value as "all" | "rarely")}>
          <List.Dropdown.Item title="All Subscriptions" value="all" icon={Icon.Envelope} />
          <List.Dropdown.Item title="Rarely Opened" value="rarely" icon={Icon.EyeDisabled} />
        </List.Dropdown>
      }
    >
      <List.EmptyView
        icon={Icon.CheckCircle}
        title={show === "rarely" ? "You read everything you get" : "No subscriptions yet"}
        description="Newsletters and promotions show up here as Bloop sorts them."
      />
      <List.Section
        title={show === "rarely" ? "Rarely Opened" : "Subscribed"}
        subtitle={subscriptions.length >= 50 ? `${active.length} · the first 50 senders` : String(active.length)}
      >
        {active.map(item)}
      </List.Section>
      <List.Section title="Unsubscribed" subtitle={String(gone.length)}>
        {gone.map(item)}
      </List.Section>
    </List>
  );
}

/** One sender's emails, through search, with every action. */
function SenderEmails({ sender, name }: { sender: string; name: string }) {
  const { showPreview } = getPreferenceValues<Preferences>();
  const [filter, setFilter] = useState("");
  const { data, isLoading, error, mutate, revalidate } = useCachedPromise(bloop.searchEmails, [sender], {
    keepPreviousData: true,
    onError: toastUnlessSetup("Couldn't load their emails", () => revalidate()),
  });
  if (error && !data) return <SetupNeeded error={error} onRetry={revalidate} title="Couldn't load their emails" />;
  return (
    <List
      isLoading={isLoading}
      isShowingDetail={showPreview && (data ?? []).some((email) => matches(email, filter))}
      filtering={false}
      searchText={filter}
      onSearchTextChange={setFilter}
      navigationTitle={name}
      searchBarPlaceholder={`Filter emails from ${name}…`}
    >
      <List.EmptyView icon={Icon.Envelope} title={`Nothing from ${name}`} />
      <EmailSections emails={data ?? []} filter={filter} onChange={changer(mutate)} />
    </List>
  );
}
