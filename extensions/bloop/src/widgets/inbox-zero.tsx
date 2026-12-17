import { Action, ActionPanel, Color, Icon, LocalStorage } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import * as bloop from "../lib/bloop";
import { fromOpenBloop, launch, problemActions, problemState, Widget } from "../lib/widget";

/** Today's pile and what's left of it. */
interface Progress {
  left: number;
  pile: number;
}

/**
 * The day's pile is what was unread the first time today the widget looked, plus whatever came in
 * after: new mail adds to it, so reading it counts too, and the ring never goes backwards for it.
 */
async function progress(): Promise<Progress> {
  return fromOpenBloop(async () => {
    const accounts = await bloop.listAccounts();
    const left = accounts.reduce((sum, account) => sum + account.unread_in_inbox, 0);
    const today = new Date().toDateString();
    const kept = await LocalStorage.getItem<string>("inbox-zero");
    const before = kept ? (JSON.parse(kept) as { day: string; pile: number; left: number }) : undefined;
    let pile = left;
    if (before?.day === today) pile = before.pile + Math.max(0, left - before.left);
    await LocalStorage.setItem("inbox-zero", JSON.stringify({ day: today, pile, left }));
    return { left, pile };
  });
}

/** How much of today's unread mail you've cleared, as a ring that fills as you go. */
export default function InboxZero() {
  const { data, isLoading, error } = useCachedPromise(progress, [], { keepPreviousData: true });
  const problem = !data ? problemState(error) : undefined;
  const cleared = data ? data.pile - data.left : 0;
  const fraction = data ? (data.pile ? cleared / data.pile : 1) : undefined;

  return (
    <Widget.Gauges
      isLoading={isLoading}
      actions={
        problem ? (
          problemActions
        ) : (
          <ActionPanel>
            <Action
              title="Open Unread"
              icon={Icon.Tray}
              onAction={() => launch("inbox", { account: "", unreadOnly: true })}
            />
          </ActionPanel>
        )
      }
    >
      {problem ? (
        <Widget.EmptyState title={problem.title} subtitle={problem.subtitle} />
      ) : (
        <Widget.EmptyState title="Inbox zero" subtitle="Nothing unread" />
      )}
      {!problem && data && (
        <Widget.Gauges.Item
          id="today"
          title={data.left === 0 ? "Inbox zero" : `${data.left} unread left`}
          subtitle={data.pile ? `${cleared} of ${data.pile} cleared today` : "Nothing unread today"}
          // The ring already shows the share cleared, so its middle says what's left to do.
          value={data.left === 0 ? "Done" : `${data.left} left`}
          fraction={fraction}
          icon={{ source: data.left === 0 ? Icon.CheckCircle : Icon.Tray, tintColor: Color.Green }}
          color={Color.Green}
          isStale={!!error}
          tooltip={error ? `Not updated: ${error.message}` : undefined}
        />
      )}
    </Widget.Gauges>
  );
}
