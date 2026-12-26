import { withCache } from "@raycast/utils";
import { callApi, Row } from "./client";

export interface Warehouse {
  name: string;
  address?: string;
  schedule?: Record<string, string>;
  latitude?: number;
  longitude?: number;
}

export interface RouteStop {
  state: "passed" | "now" | "future";
  event: string;
  side?: "sender" | "recipient";
  time?: string;
  description: string;
}

export interface ParcelExtras {
  destination?: Warehouse;
  origin?: Warehouse;
  route: RouteStop[];
}

// The user is looking at the screen, so give up much sooner than the list does
const VIEW_LIMITS = { retryDelays: [1_000, 2_000, 4_000], timeout: 10_000 };

// Branch data rarely changes, so successful answers are kept for a day
const getWarehouses = withCache((filter: Row) => callApi("Address", "getWarehouses", filter, VIEW_LIMITS), {
  maxAge: 24 * 60 * 60 * 1000,
});

async function findWarehouse(filter: Row): Promise<Row | undefined> {
  const rows = await getWarehouses(filter).catch(() => []);
  return rows[0];
}

// The ref from parcel data does not always resolve, so settlement and number are the fallback
export async function fetchWarehouse(
  ref?: string,
  settlementRef?: string,
  number?: string,
): Promise<Warehouse | undefined> {
  let row = ref ? await findWarehouse({ Ref: ref }) : undefined;
  if (!row && settlementRef && number) {
    row = await findWarehouse({ SettlementRef: settlementRef, WarehouseId: number });
  }
  if (!row) return undefined;

  return {
    name: String(row.Description ?? ""),
    address: row.ShortAddress ? String(row.ShortAddress) : undefined,
    schedule: row.Schedule as Record<string, string> | undefined,
    latitude: Number(row.Latitude) || undefined,
    longitude: Number(row.Longitude) || undefined,
  };
}

// Tells which end of the trip an event happens at, if its name says
function sideOf(event: string): RouteStop["side"] {
  if (event.includes("Sender") || event === "CreateID" || event === "Departure") return "sender";
  if (event.includes("Destination") || event.includes("Recipient")) return "recipient";
  return undefined;
}

// Undocumented method; times are marked as UTC but are Kyiv wall-clock time
export async function fetchRoute(number: string): Promise<RouteStop[]> {
  const [row] = await callApi(
    "InternetDocument",
    "getDocumentsEWMovement",
    { Number: number, NewFormat: "1" },
    VIEW_LIMITS,
  );
  const movement = (row?.movement ?? {}) as Partial<Record<RouteStop["state"], Row[]>>;

  return (["passed", "now", "future"] as const).flatMap((state) =>
    (movement[state] ?? []).map((stop) => ({
      state,
      event: String(stop.Event ?? ""),
      side: sideOf(String(stop.Event ?? "")),
      time:
        String(stop.ArrivalTime || stop.DepartureTime || stop.Date || "")
          .replace("T", " ")
          .slice(0, 19) || undefined,
      description: String(stop.EventDescription || stop.Event || ""),
    })),
  );
}
