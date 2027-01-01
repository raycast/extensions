import { Action, ActionPanel, Icon, LaunchType, launchCommand } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { initClientGlpi } from "@services/glpi";
import * as React from "react";
import { glpiIconTicketStatus } from "@ui/components/icons/glpi";
import { glpiTitleTicketStatus } from "@ui/components/titles/glpi";
import * as KeyboardCustom from "@ui/keyboard";
import { localStorage } from "@ui/localstorage";
import { WidgetServerRef, WidgetTicket } from "@widgets/data";

/**
 * "Open Tickets Command" action.
 *
 * Widgets don't support `Action.Push`, `Action.SubmitForm` and `Action.PickDate`,
 * so the documented way to reach the rest of the extension (full ticket list,
 * server setup and authentication forms) is launching the "Tickets" command.
 */
export function ActionOpenTicketsCommand(): React.JSX.Element {
  return (
    <Action
      title="Open Tickets Command"
      icon={Icon.List}
      onAction={() => launchCommand({ name: "tickets", type: LaunchType.UserInitiated })}
    />
  );
}

/**
 * "Change Selected Server..." submenu.
 *
 * Mirrors the "Tickets" command server submenu, without "Add Server" and "Edit Server"
 * (they require `Action.Push`, which widgets don't support).
 */
export function ActionChangeSelectedServer({
  servers,
  selectedServer,
  onDone,
}: {
  servers: WidgetServerRef[];
  selectedServer?: string;
  onDone: () => void;
}): React.JSX.Element {
  /**
   * Change selected server and revalidate widget data.
   */
  const onAction = React.useCallback(
    async (uuid: string) => {
      if (uuid === selectedServer) return;
      try {
        await localStorage.setSelectedGlpiServer(uuid);
        onDone();
      } catch (e) {
        await showFailureToast(e);
      }
    },
    [selectedServer, onDone],
  );

  return (
    <ActionPanel.Submenu title="Change Selected Server" icon={Icon.HardDrive}>
      {servers.map((v) => (
        <Action
          key={v.uuid}
          title={`${v.name}${v.uuid === selectedServer ? " (Current)" : ""}`}
          autoFocus={v.uuid === selectedServer}
          onAction={() => onAction(v.uuid)}
        />
      ))}
    </ActionPanel.Submenu>
  );
}

/**
 * "Change Status..." submenu.
 *
 * Mirrors the "Tickets" command status submenu.
 *
 * Ticket ids are per-server, and Raycast keeps rendering the last complete card while a reload
 * after a server switch runs: displayed tickets can come from a superseded server. The change is
 * therefore tied to `ticket.serverUuid`: refused when it no longer matches the selected server,
 * and applied through a client re-initialized for that same server (the selection may drift again
 * between rendering this action and pressing it).
 */
export function ActionChangeStatus({
  ticket,
  onDone,
}: {
  ticket: WidgetTicket;
  onDone: () => void;
}): React.JSX.Element {
  const status = [1, 2, 3, 4, 5, 6];

  /**
   * Patch ticket status and revalidate widget data.
   *
   * Refuses when the selected server no longer matches the one the ticket was loaded from,
   * then patches through that server's own client: never against whichever server the shared
   * `clientGlpi` happened to be initialized for during a switch reload.
   */
  const onAction = React.useCallback(
    async (id: number) => {
      try {
        const selectedUuid = await localStorage.getSelectedGlpiServer();
        if (selectedUuid !== ticket.serverUuid)
          throw new Error(
            "The selected GLPI server changed since this ticket was loaded. Refresh before changing statuses.",
          );

        const config = await localStorage.getGlpiServerConfig();
        const server = config?.find((v) => v.uuid === ticket.serverUuid);
        if (!server)
          throw new Error(
            "This ticket's GLPI server is no longer configured. Refresh to reload the available servers.",
          );

        /* Re-initialize from the ticket's own server config, so the patch stays on the right server even if the selection drifted since this render. */
        const client = initClientGlpi(server.endpoint, server.clientid, server.clientsecret);
        await client.patchAssistanceTicket(ticket.id, { status: { id: id } });
        onDone();
      } catch (e) {
        const error = e instanceof Error ? e : new Error("Error changing ticket status.", { cause: e });
        await showFailureToast(error);
      }
    },
    [ticket, onDone],
  );

  return (
    <ActionPanel.Submenu title="Change Status" icon={Icon.Pencil} shortcut={KeyboardCustom.ChangeStatus}>
      {status.map((v) => (
        <Action
          key={v}
          title={`${glpiTitleTicketStatus[v]}${v === ticket.statusId ? " [Current]" : ""}`}
          icon={glpiIconTicketStatus[v]}
          autoFocus={v === ticket.statusId}
          onAction={() => onAction(v)}
        />
      ))}
    </ActionPanel.Submenu>
  );
}
