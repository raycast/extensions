import { GlpiApiError } from "@api/glpi/main";
import { getAssistanceTickets, initClientGlpi } from "@services/glpi";
import { localStorage } from "@ui/localstorage";
import type * as Types from "@ui/types";

/**
 * RSQL filter used by the "Tickets" widget.
 *
 * Matches the "New", "Processing" (assigned and planned) and "Approval" statuses
 * available on the "Tickets" command filters.
 */
export const WIDGET_TICKETS_FILTER = "status.id=in=(1,2,3,10)";

/**
 * Ordering used by the "Tickets" widget, same as the "Tickets" command.
 */
export const WIDGET_TICKETS_ORDER = "date_mod:desc";

/**
 * Maximum number of items a `Widget.List` card renders.
 *
 * Raycast shows at most 12 items per card, so the executor never returns more.
 */
export const WIDGET_MAX_ITEMS = 12;

/**
 * GLPI server reference, safe for caching (no OAuth2 credentials).
 */
export interface WidgetServerRef {
  uuid: string;
  name: string;
}

/**
 * Ticket fields rendered by the "Tickets" widget.
 */
export interface WidgetTicket {
  id: number;
  name: string;
  /** GLPI status id. Used for the item icon and the "Change Status..." action. */
  statusId: number;
  /** UUID of the selected GLPI server this ticket was loaded from. Ticket ids are per-server, so
   * status changes refuse to apply when the selection no longer matches (the widget still renders
   * the last complete card while a reload after a server switch is running). */
  serverUuid: string;
}

/**
 * Failure states rendered as `Widget.EmptyState`.
 *
 * Widgets can't push views, so every failure keeps the widget template and its
 * actions: the "Open Tickets Command" action lets the user configure a server or
 * sign in again from the "Tickets" command. When the servers were resolved before the
 * fetch threw, `auth-required` and `error` also carry them, so the card still offers
 * "Refresh" and "Change Selected Server..." when no ticket rows exist to hold them.
 *
 * - `no-server`: no GLPI server is configured.
 * - `auth-required`: stored session expired or missing. Re-authentication must happen
 *   from the "Tickets" command (widgets can't push the `AuthForm`).
 * - `error`: any other error: server unreachable, unexpected response, storage read
 *   failed, endpoint not a valid URL, ...
 */
export type WidgetFailure =
  | { type: "no-server" }
  | { type: "auth-required"; servers?: WidgetServerRef[]; selectedServer?: string }
  | { type: "error"; message: string; servers?: WidgetServerRef[]; selectedServer?: string };

/**
 * Successful payload of the "Tickets" widget.
 */
export interface TicketsWidgetSuccess {
  type: "ok";
  /** Endpoint of the selected GLPI server. Used to build the ticket URL. */
  endpoint: string;
  /** Configured GLPI servers (without credentials). */
  servers: WidgetServerRef[];
  /** UUID of the selected GLPI server. */
  selectedServer: string;
  /** Tickets rendered by the widget, max `WIDGET_MAX_ITEMS`. */
  tickets: WidgetTicket[];
}

export type TicketsWidgetData = WidgetFailure | TicketsWidgetSuccess;

/**
 * Classify an unexpected error into a `WidgetFailure`.
 *
 * @param e - Caught error.
 * @param serversInfo - Configured servers and selected UUID when they were resolved before
 *   the throw: carried by the failure so the card can still offer "Refresh" and
 *   "Change Selected Server..." without ticket rows. Missing when resolution itself failed.
 *
 * @returns `WidgetFailure` to render as `Widget.EmptyState`.
 */
function classifyWidgetError(
  e: unknown,
  serversInfo?: { servers: WidgetServerRef[]; selectedServer: string },
): WidgetFailure {
  /* Session expired or missing: re-authentication is only possible from the "Tickets" command. */
  if (e instanceof GlpiApiError && e.code === "GLPI_API_SERVER_AUTH_EXPIRED")
    return { type: "auth-required", ...serversInfo };

  const message = e instanceof Error ? e.message : "Unexpected error.";
  return { type: "error", message, ...serversInfo };
}

/**
 * Resolve the selected GLPI server and init the GLPI API client.
 *
 * Can reject: reading the server config from storage throws on malformed data or storage
 * failures, and `initClientGlpi` fails on a non-URL endpoint. `fetchTicketsWidgetData`
 * catches those into an `error` failure.
 *
 * @returns `ResolvedGlpiServer` with the server config and the full config list,
 * or a `WidgetFailure` when no server is configured.
 */
async function resolveSelectedGlpiServer(): Promise<
  { ok: false; failure: WidgetFailure } | { ok: true; server: Types.GlpiServer; config: Types.GlpiServer[] }
> {
  const config = await localStorage.getGlpiServerConfig();
  if (!config || config.length === 0) return { ok: false, failure: { type: "no-server" } };

  const selectedUuid = await localStorage.getSelectedGlpiServer();
  const server = config.find((v) => v.uuid === selectedUuid);
  if (!server) return { ok: false, failure: { type: "no-server" } };

  initClientGlpi(server.endpoint, server.clientid, server.clientsecret);

  return { ok: true, server, config };
}

/**
 * Fetch tickets for the "Tickets" widget.
 *
 * Uses the same ordering and filter of the "Tickets" command:
 * `WIDGET_TICKETS_FILTER` ordered by `WIDGET_TICKETS_ORDER`.
 *
 * Never rejects: every rejection is classified into a failure payload so the card shows an
 * error empty state instead of looking like it has zero tickets. A rejection would leave
 * `data` undefined for the widget anyway (the hooks' fallback toast skips Background runs).
 *
 * @returns `TicketsWidgetData`.
 */
export async function fetchTicketsWidgetData(): Promise<TicketsWidgetData> {
  /* Kept outside the try: when resolution succeeds, failures also carry the servers so switching stays possible without ticket rows. */
  let serversInfo: { servers: WidgetServerRef[]; selectedServer: string } | undefined;

  try {
    const resolved = await resolveSelectedGlpiServer();
    if (!resolved.ok) return resolved.failure;
    const { server, config } = resolved;

    /* Servers reference for the card actions: carried by failures too. */
    serversInfo = {
      servers: config.map((v) => ({ uuid: v.uuid, name: v.name })),
      selectedServer: server.uuid,
    };

    const tickets = await getAssistanceTickets(
      server.uuid,
      WIDGET_TICKETS_FILTER,
      undefined,
      undefined,
      WIDGET_TICKETS_ORDER,
    );

    return {
      type: "ok",
      endpoint: server.endpoint,
      servers: serversInfo.servers,
      selectedServer: serversInfo.selectedServer,
      tickets: tickets.slice(0, WIDGET_MAX_ITEMS).map((t) => ({
        id: t.id,
        name: t.name,
        statusId: t.status.id,
        serverUuid: server.uuid,
      })),
    };
  } catch (e) {
    return classifyWidgetError(e, serversInfo);
  }
}
