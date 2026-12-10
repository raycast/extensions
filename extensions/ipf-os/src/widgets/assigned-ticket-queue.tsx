import { Action, ActionPanel, Color, Icon, Widget, getPreferenceValues, open } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { requestPage } from "../lib/api/client";
import { getAuthProvider } from "../lib/auth";
import { ticketWebUrl } from "../lib/config";
import type { Ticket } from "../lib/domain/ticket";
import { isOverdue, statusIcon, statusLabel } from "../lib/ui/presentation";
import { openWidgetCommand, useWidgetData } from "./shared";

const PAGE_SIZE = 3;
const loadQueue = () =>
  requestPage<Ticket>({ path: "/tickets/mine", query: { pageSize: PAGE_SIZE, status: "OPEN,IN_PROGRESS,BLOCKED" } });

async function openTicket(ticketId: string, subject: string) {
  try {
    if ((await getAuthProvider().getCachedSession())?.subject !== subject) {
      await openWidgetCommand("search-tickets", { scope: "assigned" });
      return;
    }
    await open(ticketWebUrl(ticketId));
  } catch (error) {
    await showFailureToast(error, { title: "Could Not Open Ticket" });
  }
}

export default function AssignedTicketQueue() {
  const { showTicketTitles } = getPreferenceValues<Preferences.Widgets.AssignedTicketQueue>();
  const { data, isLoading, error, needsSignIn, accessDenied, revalidate } = useWidgetData(loadQueue, 15);
  const queue = error ? undefined : data;
  const tickets = queue?.data.items.slice(0, PAGE_SIZE) ?? [];
  const shortcutIndex = Math.floor(tickets.length / 2);
  const empty = needsSignIn
    ? { title: "Connect to iPF OS", subtitle: "Sign in to see your assignments" }
    : accessDenied
      ? { title: "Tickets access required", subtitle: "Open Search Tickets for details" }
      : error
        ? { title: "Couldn’t load tickets", subtitle: "Refresh to try again" }
        : { title: "No active assignments" };
  const queueAction = (
    <Action
      title={needsSignIn ? "Connect Account" : "Open Assigned Tickets"}
      icon={needsSignIn ? Icon.Key : Icon.Tray}
      onAction={() => openWidgetCommand("search-tickets", { scope: "assigned" })}
    />
  );
  const queueIcon = {
    value: { source: { light: "extension-icon.png", dark: "extension-icon@dark.png" } },
    tooltip: needsSignIn ? "Connect to iPF OS" : "Open Assigned Tickets",
  };
  const actions = (
    <ActionPanel>
      {queueAction}
      <Action title="Refresh Tickets" icon={Icon.ArrowClockwise} onAction={revalidate} />
    </ActionPanel>
  );

  return (
    <Widget.List isLoading={isLoading} layout={Widget.List.Layout.Rows} actions={actions}>
      {(!queue || !tickets.length) && (
        <Widget.List.Item
          id="assigned-to-me"
          {...(isLoading ? { title: "Assigned to Me" } : empty)}
          icon={queueIcon}
          accessories={[{ icon: Icon.ArrowNe }]}
          actions={actions}
        />
      )}
      {queue &&
        tickets.map((ticket, index) => {
          const overdue = isOverdue(ticket);
          const opensQueue = index === shortcutIndex;
          return (
            <Widget.List.Item
              key={ticket.id}
              id={ticket.id}
              icon={opensQueue ? queueIcon : statusIcon(ticket.status)}
              title={showTicketTitles ? ticket.title : ticket.ticketNumber}
              subtitle={showTicketTitles ? ticket.ticketNumber : statusLabel(ticket.status)}
              accessories={overdue ? [{ text: { value: "Overdue", color: Color.Red } }] : undefined}
              actions={
                <ActionPanel>
                  {opensQueue && queueAction}
                  <Action
                    title="Open Ticket in Browser"
                    icon={Icon.ArrowNe}
                    onAction={() => openTicket(ticket.id, queue.subject)}
                  />
                </ActionPanel>
              }
            />
          );
        })}
    </Widget.List>
  );
}
