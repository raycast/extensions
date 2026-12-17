import { Action, ActionPanel, Color, Icon, showHUD } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import * as bloop from "../lib/bloop";
import { parseAddress } from "../lib/format";
import { fromOpenBloop, launch, problemActions, problemState, staleRow, Widget } from "../lib/widget";

/** "4 days": how long an email has gone unanswered. */
function waited(since: string): string {
  const days = Math.floor((Date.now() - new Date(since).getTime()) / 86_400_000);
  if (days < 1) return "Today";
  return days === 1 ? "1 day" : days < 14 ? `${days} days` : `${Math.floor(days / 7)} weeks`;
}

/** Emails you sent that nobody has answered, longest waiting first. */
export default function WaitingForReply() {
  const { data, isLoading, error, revalidate } = useCachedPromise(
    () => fromOpenBloop(() => bloop.listFollowUps()),
    [],
    {
      keepPreviousData: true,
    },
  );
  const problem = !data ? problemState(error) : undefined;
  const off = data && "off" in data ? data.off : undefined;
  const emails =
    data && !("off" in data) ? [...data].sort((a, b) => a.waiting_since.localeCompare(b.waiting_since)) : [];

  return (
    <Widget.List
      layout="rows"
      isLoading={isLoading}
      actions={
        problem ? (
          problemActions
        ) : (
          <ActionPanel>
            <Action title="Open Follow-Ups" icon={Icon.Clock} onAction={() => launch("follow-ups")} />
          </ActionPanel>
        )
      }
    >
      {problem ? (
        <Widget.EmptyState title={problem.title} subtitle={problem.subtitle} />
      ) : off ? (
        <Widget.EmptyState title="Follow-up reminders are off" subtitle="Turn them on in Bloop.email → Settings" />
      ) : (
        <Widget.EmptyState title="Nobody owes you a reply" subtitle="Every sent email answered" />
      )}
      {data && error && staleRow(error, revalidate)}
      {emails.slice(0, data && error ? 11 : 12).map((email) => {
        const days = (Date.now() - new Date(email.waiting_since).getTime()) / 86_400_000;
        return (
          <Widget.List.Item
            key={email.id}
            id={email.id}
            icon={Icon.Clock}
            title={email.subject || "(No Subject)"}
            subtitle={email.to.map((to) => parseAddress(to).name).join(", ")}
            accessories={[
              {
                text: {
                  value: waited(email.waiting_since),
                  color: days >= 7 ? Color.Red : days >= 3 ? Color.Orange : Color.SecondaryText,
                },
              },
            ]}
            actions={
              <ActionPanel>
                <Action
                  title="Open in Bloop"
                  icon={Icon.AppWindow}
                  onAction={() => bloop.openInBloop(email.id).catch((e) => showHUD(`Couldn't open it: ${e.message}`))}
                />
                <Action title="Open Follow-Ups" icon={Icon.Clock} onAction={() => launch("follow-ups")} />
              </ActionPanel>
            }
          />
        );
      })}
    </Widget.List>
  );
}
