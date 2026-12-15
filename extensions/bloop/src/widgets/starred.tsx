import { Action, ActionPanel, Color, Icon, showHUD } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import * as bloop from "../lib/bloop";
import { parseAddress, shortWhen } from "../lib/format";
import { fromOpenBloop, launch, problemActions, problemState, Widget } from "../lib/widget";

/** Your starred emails, newest first: what you marked as mattering. Clicking one opens it in Bloop. */
export default function Starred() {
  const { data, isLoading, error, revalidate } = useCachedPromise(
    () => fromOpenBloop(() => bloop.listEmails({ mailbox: "flagged", limit: 12 })),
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
            <Action
              title="Open Starred"
              icon={Icon.Star}
              onAction={() => launch("browse-mailbox", { mailbox: "flagged" })}
            />
          </ActionPanel>
        )
      }
    >
      {problem ? (
        <Widget.EmptyState title={problem.title} subtitle={problem.subtitle} />
      ) : (
        <Widget.EmptyState title="Nothing starred" subtitle="Star an email in Bloop to keep it here" />
      )}
      {(data ?? []).map((email) => (
        <Widget.List.Item
          key={email.id}
          id={email.id}
          // The sender sits in the star's tooltip: beside the subject, a small widget cuts both short.
          icon={{ value: { source: Icon.Star, tintColor: Color.Yellow }, tooltip: parseAddress(email.from).name }}
          title={email.subject || "(No Subject)"}
          accessories={[{ text: shortWhen(email.date) }]}
          actions={
            <ActionPanel>
              <Action
                title="Open in Bloop"
                icon={Icon.AppWindow}
                onAction={() => bloop.openInBloop(email.id).catch((e) => showHUD(`Couldn't open it: ${e.message}`))}
              />
              <Action
                title="Unstar"
                icon={Icon.StarDisabled}
                onAction={async () => {
                  try {
                    await bloop.mark("unflagged", [email.id]);
                    revalidate();
                  } catch (e) {
                    await showHUD(`Couldn't unstar it: ${e instanceof Error ? e.message : e}`);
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
