import { Action, ActionPanel, Color, Icon, Image, showHUD } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import * as bloop from "../lib/bloop";
import { parseAddress, shortWhen } from "../lib/format";
import type { Email, OutboxEmail } from "../lib/types";
import { fromOpenBloop, launch, openBloopAction, problemActions, problemState, staleRow, Widget } from "../lib/widget";

/** One row: an email waiting to go, or a snoozed email coming back. */
type Row = { kind: "outbox"; at: number; email: OutboxEmail } | { kind: "snoozed"; at: number; email: Email };

/** Failed sends first, as they need you; then whatever happens soonest. */
async function comingUp(): Promise<Row[]> {
  return fromOpenBloop(async () => {
    const [outbox, snoozed] = await Promise.all([bloop.listOutbox(), bloop.listEmails({ mailbox: "snoozed" })]);
    const rows: Row[] = [
      ...outbox.map((email) => ({
        kind: "outbox" as const,
        at: email.state === "failed" ? 0 : new Date(email.send_at).getTime(),
        email,
      })),
      ...snoozed.map((email) => ({
        kind: "snoozed" as const,
        at: new Date(email.snoozed_until ?? email.date).getTime(),
        email,
      })),
    ];
    return rows.sort((a, b) => a.at - b.at);
  });
}

const state: Record<OutboxEmail["state"], { text: string; color: Color; icon: Image.ImageLike }> = {
  failed: { text: "Failed", color: Color.Red, icon: { source: Icon.ExclamationMark, tintColor: Color.Red } },
  sending: { text: "Sending", color: Color.Green, icon: { source: Icon.Airplane, tintColor: Color.Green } },
  undo_send: { text: "Sending soon", color: Color.Orange, icon: { source: Icon.Hourglass, tintColor: Color.Orange } },
  scheduled: { text: "", color: Color.SecondaryText, icon: { source: Icon.Airplane, tintColor: Color.Blue } },
};

/** Emails scheduled to send and snoozed emails coming back, soonest first, and any that failed to send. */
export default function ComingUp() {
  const { data, isLoading, error, revalidate } = useCachedPromise(comingUp, [], { keepPreviousData: true });
  const problem = !data ? problemState(error) : undefined;
  const openOutbox = () => launch("outbox");
  // Snoozed mail from every account, as the card shows, whichever account Browse Mailbox was last on.
  const openSnoozed = () => launch("browse-mailbox", { mailbox: "snoozed", account: "" });

  async function act(work: () => Promise<unknown>, failure: string) {
    try {
      await work();
      revalidate();
    } catch (e) {
      await showHUD(`${failure}: ${e instanceof Error ? e.message : e}`);
    }
  }

  return (
    <Widget.List
      layout="rows"
      isLoading={isLoading}
      actions={
        problem ? (
          problemActions
        ) : (
          <ActionPanel>
            <Action title="Open Scheduled & Outbox" icon={Icon.Airplane} onAction={openOutbox} />
            <Action title="Open Snoozed" icon={Icon.Clock} onAction={openSnoozed} />
          </ActionPanel>
        )
      }
    >
      {problem ? (
        <Widget.EmptyState title={problem.title} subtitle={problem.subtitle} />
      ) : (
        <Widget.EmptyState title="Nothing coming up" subtitle="No scheduled or snoozed emails" />
      )}
      {data && error && staleRow(error, revalidate)}
      {(data ?? []).slice(0, error ? 11 : 12).map((row) =>
        row.kind === "outbox" ? (
          <Widget.List.Item
            key={row.email.outbox_id}
            id={row.email.outbox_id}
            // Who it's to sits in the icon's tooltip: beside the subject, a small widget cuts both short.
            icon={{
              value: state[row.email.state].icon,
              tooltip: `To ${row.email.to.map((to) => parseAddress(to).name).join(", ")}`,
            }}
            title={row.email.subject || "(No Subject)"}
            accessories={[
              {
                text: {
                  value: row.email.state === "scheduled" ? shortWhen(row.email.send_at) : state[row.email.state].text,
                  color: state[row.email.state].color,
                },
              },
            ]}
            actions={
              <ActionPanel>
                <Action title="Open Scheduled & Outbox" icon={Icon.Airplane} onAction={openOutbox} />
                {openBloopAction}
                {row.email.state !== "sending" && (
                  <ActionPanel.Section>
                    <Action
                      title={row.email.state === "failed" ? "Try Again" : "Send Now"}
                      icon={Icon.Airplane}
                      onAction={() => act(() => bloop.sendNow(row.email.outbox_id), "Couldn't send it")}
                    />
                  </ActionPanel.Section>
                )}
              </ActionPanel>
            }
          />
        ) : (
          <Widget.List.Item
            key={row.email.id}
            id={row.email.id}
            icon={{
              value: { source: Icon.Clock, tintColor: Color.Purple },
              tooltip: parseAddress(row.email.from).name,
            }}
            title={row.email.subject || "(No Subject)"}
            accessories={[{ text: shortWhen(row.email.snoozed_until ?? row.email.date) }]}
            actions={
              <ActionPanel>
                <Action
                  title="Open in Bloop"
                  icon={Icon.AppWindow}
                  onAction={() => act(() => bloop.openInBloop(row.email.id), "Couldn't open it")}
                />
                <Action title="Open Snoozed" icon={Icon.Clock} onAction={openSnoozed} />
                <ActionPanel.Section>
                  <Action
                    title="Unsnooze"
                    icon={Icon.Tray}
                    onAction={() => act(() => bloop.unsnooze([row.email.id]), "Couldn't unsnooze it")}
                  />
                </ActionPanel.Section>
              </ActionPanel>
            }
          />
        ),
      )}
    </Widget.List>
  );
}
