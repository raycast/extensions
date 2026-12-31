import { Action, ActionPanel, Color, Icon, Keyboard, List } from "@raycast/api";
import { getAvatarIcon, useCachedPromise } from "@raycast/utils";
import { ComposeForm } from "./components/ComposeForm";
import { EmailDetail } from "./components/EmailDetail";
import { perform } from "./components/EmailActions";
import { needsSetup, SetupNeeded, toastUnlessSetup } from "./components/SetupNeeded";
import { ThreadView } from "./components/ThreadView";
import * as bloop from "./lib/bloop";
import { longWhen, parseAddress } from "./lib/format";
import type { Email, FollowUp } from "./lib/types";

/** "3 days", "2 weeks": how long an email has gone unanswered. */
function waited(since: string): string {
  const days = Math.floor((Date.now() - new Date(since).getTime()) / 86_400_000);
  if (days < 1) return "Today";
  if (days < 14) return `${days} ${days === 1 ? "day" : "days"}`;
  const weeks = Math.floor(days / 7);
  return `${weeks} weeks`;
}

/** Emails you sent that nobody has answered yet, longest waiting first. */
export default function FollowUps() {
  const { data, isLoading, error, revalidate, mutate } = useCachedPromise(() => bloop.listFollowUps(), [], {
    keepPreviousData: true,
    onError: toastUnlessSetup("Couldn't load follow-ups", () => revalidate()),
  });

  // Setup problems, and a failure with nothing to show, get a screen of their own rather than an empty list.
  if (needsSetup(error) || (error && !data)) {
    return <SetupNeeded error={error} onRetry={revalidate} title="Couldn't load follow-ups" />;
  }

  if (data && "off" in data) {
    return (
      <List>
        <List.EmptyView
          icon={Icon.BellDisabled}
          title="Follow-up reminders are off"
          description={data.off}
          actions={
            <ActionPanel>
              <Action title="Open Bloop.email" icon={Icon.AppWindow} onAction={bloop.openBloop} />
              <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={revalidate} />
            </ActionPanel>
          }
        />
      </List>
    );
  }

  const emails = [...(data ?? [])].sort((a, b) => a.waiting_since.localeCompare(b.waiting_since));
  const onChange = async (change: Promise<unknown>, update?: (emails: Email[]) => Email[]) => {
    await mutate(
      change,
      update ? { optimisticUpdate: (data) => update((data ?? []) as FollowUp[]) as FollowUp[] } : undefined,
    );
  };

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Filter emails waiting for a reply…">
      <List.EmptyView
        icon={Icon.CheckCircle}
        title="Nobody owes you a reply"
        description="Emails you send that go unanswered show up here."
      />
      {emails.map((email) => {
        const to = email.to.map((address) => parseAddress(address).name);
        const days = (Date.now() - new Date(email.waiting_since).getTime()) / 86_400_000;
        return (
          <List.Item
            key={email.id}
            icon={getAvatarIcon(to[0] || "?")}
            title={to.join(", ") || "—"}
            subtitle={email.subject || "(No Subject)"}
            keywords={[...email.to, email.subject]}
            accessories={[
              {
                tag: {
                  value: waited(email.waiting_since),
                  color: days >= 7 ? Color.Red : days >= 3 ? Color.Orange : Color.SecondaryText,
                },
                tooltip: `Sent ${longWhen(email.waiting_since)}`,
              },
            ]}
            actions={
              <ActionPanel title={email.subject || "(No Subject)"}>
                <Action.Push
                  title="Follow up"
                  icon={Icon.Reply}
                  target={<ComposeForm mode="reply-all" email={email} onSent={revalidate} />}
                />
                <Action
                  title="Stop Waiting"
                  icon={Icon.CheckCircle}
                  shortcut={{ modifiers: ["cmd"], key: "d" }}
                  onAction={() =>
                    perform(
                      "Marking done…",
                      () => bloop.markDone([email.id]),
                      onChange,
                      (emails) => emails.filter((other) => other.id !== email.id),
                      false,
                    )
                  }
                />
                <Action.Push
                  title="Read Email"
                  icon={Icon.Eye}
                  shortcut={Keyboard.Shortcut.Common.ToggleQuickLook}
                  target={<EmailDetail email={email} onChange={onChange} />}
                />
                <Action.Push
                  title="View Conversation"
                  icon={Icon.SpeechBubble}
                  shortcut={{ modifiers: ["cmd"], key: "t" }}
                  target={<ThreadView email={email} onChange={onChange} />}
                />
                <Action
                  title="Open in Bloop"
                  icon={Icon.AppWindow}
                  shortcut={Keyboard.Shortcut.Common.Open}
                  onAction={() => perform("Opening…", () => bloop.openInBloop(email.id), onChange, undefined, false)}
                />
                <Action
                  title="Reload"
                  icon={Icon.ArrowClockwise}
                  shortcut={Keyboard.Shortcut.Common.Refresh}
                  onAction={revalidate}
                />
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}
