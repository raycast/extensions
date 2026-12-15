import { Action, ActionPanel, Color, Icon, showHUD } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import * as bloop from "../lib/bloop";
import { parseAddress, shortWhen } from "../lib/format";
import { fromOpenBloop, launch, problemActions, problemState, Widget } from "../lib/widget";

/** The newest unread emails across every account. Clicking one opens it in Bloop. */
export default function LatestMail() {
  const { data, isLoading, error, revalidate } = useCachedPromise(
    () => fromOpenBloop(() => bloop.listEmails({ unread: true, limit: 12 })),
    [],
    { keepPreviousData: true },
  );
  const problem = !data ? problemState(error) : undefined;

  return (
    <Widget.List
      layout="rows"
      isLoading={isLoading && !data && !error}
      actions={
        problem ? (
          problemActions
        ) : (
          <ActionPanel>
            <Action title="Open Inbox" icon={Icon.Tray} onAction={() => launch("inbox", { unreadOnly: true })} />
          </ActionPanel>
        )
      }
    >
      {problem ? (
        <Widget.EmptyState title={problem.title} subtitle={problem.subtitle} />
      ) : (
        <Widget.EmptyState title="Nothing unread" subtitle="You're all caught up" />
      )}
      {(data ?? []).map((email) => (
        <Widget.List.Item
          key={email.id}
          id={email.id}
          icon={{ source: Icon.CircleFilled, tintColor: Color.Blue }}
          title={email.subject || "(No Subject)"}
          subtitle={parseAddress(email.from).name}
          accessories={[{ text: shortWhen(email.date) }]}
          actions={
            <ActionPanel>
              <Action
                title="Open in Bloop"
                icon={Icon.AppWindow}
                onAction={() => bloop.openInBloop(email.id).catch((e) => showHUD(`Couldn't open it: ${e.message}`))}
              />
              <Action
                title="Mark as Read"
                icon={Icon.Envelope}
                onAction={async () => {
                  try {
                    await bloop.mark("read", [email.id]);
                    revalidate();
                  } catch (e) {
                    await showHUD(`Couldn't mark it read: ${e instanceof Error ? e.message : e}`);
                  }
                }}
              />
            </ActionPanel>
          }
        />
      ))}
    </Widget.List>
  );
}
