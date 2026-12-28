import { Action, ActionPanel, Keyboard, Widget } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import * as React from "react";
import { ActionRefresh } from "@ui/components/actions/common";
import { glpiIconTicketStatus } from "@ui/components/icons/glpi";
import { ActionChangeSelectedServer, ActionChangeStatus, ActionOpenTicketsCommand } from "@widgets/components/actions";
import WidgetFailureEmptyState from "@widgets/components/empty-state";
import { fetchTicketsWidgetData, WidgetTicket } from "@widgets/data";

/**
 * Widget: Tickets (`Widget.List`, tiles layout).
 *
 * Shows tickets from the selected GLPI server with the same order and filter of the
 * "Tickets" command (`WIDGET_TICKETS_FILTER`, ordered by `WIDGET_TICKETS_ORDER`).
 *
 * Each ticket item carries the "Tickets" command actions with the same grouping:
 * - "Open Tickets Command": always the first entry, above the sections
 * - Section "Tickets": "Open in Browser", "Refresh", "Change Status..."
 * - Section "Glpi Server": "Change Selected Server..."
 *
 * A load that fails never looks like zero tickets: failures keep the template with an
 * error empty state (`WidgetFailureEmptyState`) and the card actions below. The payload is
 * hardened to not reject (`fetchTicketsWidgetData`), but a hook-level rejection with nothing
 * cached is still rendered as an error; when cached data exists, Raycast keeps showing it.
 *
 * The card keeps its own actions when it renders `Widget.EmptyState` (no tickets,
 * server unreachable, sign-in required), so the user can always retry or switch:
 * - "Open Tickets Command" is the primary action
 * - "Refresh" retries loading the data
 * - Section "Glpi Server": "Change Selected Server...", when servers are configured
 */
export default function TicketsWidget(): React.ReactElement {
  const { data, error, isLoading, revalidate } = useCachedPromise(fetchTicketsWidgetData, []);

  /* Selected GLPI server data, available only on success */
  const endpoint = data?.type === "ok" ? data.endpoint : undefined;
  /* Also carried by `auth-required` and `error` failures: switching stays possible without ticket rows. */
  const servers = data && data.type !== "no-server" ? data.servers : undefined;
  const selectedServer = data && data.type !== "no-server" ? data.selectedServer : undefined;
  const tickets = data?.type === "ok" ? data.tickets : undefined;

  /* Item actions: same grouping of the "Tickets" command. "Open Tickets Command" is always the first entry, above the sections. */
  const renderItemActions = (ticket: WidgetTicket): React.JSX.Element => (
    <ActionPanel>
      <ActionOpenTicketsCommand />
      <ActionPanel.Section title="Tickets">
        {endpoint && (
          <Action.OpenInBrowser
            title="Open in Browser"
            url={new URL(`front/ticket.form.php?id=${ticket.id}`, endpoint).href}
            shortcut={Keyboard.Shortcut.Common.Open}
          />
        )}
        <ActionRefresh
          onAction={() => {
            revalidate();
          }}
        />
        <ActionChangeStatus ticket={ticket} onDone={revalidate} />
      </ActionPanel.Section>
      {servers && (
        <ActionPanel.Section title="Glpi Server">
          <ActionChangeSelectedServer servers={servers} selectedServer={selectedServer} onDone={revalidate} />
        </ActionPanel.Section>
      )}
    </ActionPanel>
  );

  return (
    <Widget.List
      isLoading={isLoading}
      layout={Widget.List.Layout.Tiles}
      actions={
        <ActionPanel>
          <ActionOpenTicketsCommand />
          <ActionRefresh
            onAction={() => {
              revalidate();
            }}
          />
          {servers && (
            <ActionPanel.Section title="Glpi Server">
              <ActionChangeSelectedServer servers={servers} selectedServer={selectedServer} onDone={revalidate} />
            </ActionPanel.Section>
          )}
        </ActionPanel>
      }
    >
      {data && data.type !== "ok" ? (
        /* Failure payload: storage read, sign-in required, server unreachable, ... */
        <WidgetFailureEmptyState failure={data} />
      ) : !data && error ? (
        /* Hook-level rejection with nothing cached (safety net): an error state, not zero tickets. */
        <WidgetFailureEmptyState failure={{ type: "error", message: error.message }} />
      ) : (
        <Widget.EmptyState title="Current Tickets: 0" subtitle="Enjoy the peace and quiet while it lasts! 🤫" />
      )}
      {tickets?.map((ticket) => (
        <Widget.List.Item
          key={String(ticket.id)}
          id={String(ticket.id)}
          title={ticket.name}
          subtitle={`#${ticket.id}`}
          icon={glpiIconTicketStatus[ticket.statusId]}
          actions={renderItemActions(ticket)}
        />
      ))}
    </Widget.List>
  );
}
