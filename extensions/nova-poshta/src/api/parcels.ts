import { callApi, formatDate, Row } from "./client";
import { fetchArchive, fetchOwnPhone } from "./history";
import { fetchPending } from "./pending";

export type Direction = "incoming" | "outgoing";
export type Stage = "waiting" | "transit" | "created" | "other" | "received";

export interface Parcel {
  number: string;
  direction: Direction;
  stage: Stage;
  status: string;
  statusCode: string;
  serviceType?: string;
  category?: string;
  senderWarehouseRef?: string;
  senderSettlementRef?: string;
  senderWarehouseNumber?: string;
  updated?: string;
  description?: string;
  sender?: string;
  senderContact?: string;
  recipient?: string;
  recipientContact?: string;
  from?: string;
  to?: string;
  address?: string;
  originAddress?: string;
  senderPhone?: string;
  recipientPhone?: string;
  warehouseRef?: string;
  settlementRef?: string;
  warehouseNumber?: string;
  expected?: string;
  arrived?: string;
  received?: string;
  autoReturn?: string;
  deliveryCost?: number;
  payer?: string;
  paymentStatus?: string;
  cashOnDelivery?: number;
  declaredValue?: number;
  weight?: number;
}

const DAY = 24 * 60 * 60 * 1000;
const HISTORY_DAYS = 90;
// Waybills that were created but never handed over drop out after this period
const CREATED_DAYS = 14;
const ARCHIVE_DAYS = 180;

const STAGE_CODES: Record<Exclude<Stage, "other">, string[]> = {
  waiting: ["7", "8"],
  transit: ["4", "41", "5", "6", "12", "101", "104", "111", "112"],
  created: ["1"],
  received: ["9", "10", "11", "106"],
};

function stageOf(code: string): Stage {
  const match = Object.entries(STAGE_CODES).find(([, codes]) => codes.includes(code));
  return (match?.[0] as Stage | undefined) ?? "other";
}

function text(value: unknown): string | undefined {
  if (typeof value !== "string" && typeof value !== "number") return undefined;
  const result = String(value).trim();
  return result && !result.startsWith("0001-01-01") ? result : undefined;
}

function amount(value: unknown): number | undefined {
  return Number(value) || undefined;
}

function toParcel(row: Row, direction: Direction): Parcel {
  const code = String(row.TrackingStatusCode);
  const stage = stageOf(code);
  const address = (row.SettlmentAddressData ?? {}) as Row;

  return {
    number: String(row.Number),
    direction,
    stage,
    statusCode: code,
    serviceType: text(row.ServiceType),
    category: text(row.CategoryOfWarehouse),
    senderWarehouseRef: text(address.SenderWarehouseRef),
    senderSettlementRef: text(address.SenderSettlementRef),
    senderWarehouseNumber: text(address.SenderWarehouseNumber),
    status: text(row.TrackingStatusName) ?? `Status ${code}`,
    updated: text(row.TrackingUpdateDate),
    description: text(row.CargoDescription),
    sender: text(row.CounterpartySenderDescription),
    senderContact: text(row.SenderName),
    recipient: text(row.CounterpartyRecipientDescription),
    recipientContact: text(row.RecipientFullName) ?? text(row.RecipientName),
    from: text(row.CitySenderDescription),
    to: text(row.CityRecipientDescription) ?? text(address.RecipientSettlementDescription),
    address: text(row.RecipientAddressDescription),
    originAddress: text(row.SenderAddressDescription),
    senderPhone: text(row.PhoneSender) ?? text(row.SendersPhone),
    recipientPhone: text(row.PhoneRecipient) ?? text(row.RecipientsPhone),
    warehouseRef: text(address.RecipientWarehouseRef),
    settlementRef: text(address.RecipientSettlementRef),
    warehouseNumber: text(address.RecipientWarehouseNumber),
    expected: text(row.ScheduledDeliveryDate),
    arrived: text(row.ArrivalDateTime),
    received: stage === "received" ? text(row.ReceivingDateTime) : undefined,
    autoReturn: stage === "received" ? undefined : text(row.CargoAutoReturnDate),
    deliveryCost: amount(row.DocumentCost),
    payer: text(row.PayerType),
    paymentStatus: text(row.ExpressWaybillPaymentStatus),
    cashOnDelivery: amount(row.AfterpaymentOnGoodsCost) ?? amount(row.RedeliverySum),
    declaredValue: amount(row.Cost),
    weight: amount(row.DocumentWeight),
  };
}

// A redirect or a return opens a second waybill; the one it replaces is hidden
function withoutSuperseded(rows: Row[]): Row[] {
  const numbers = new Set(rows.map((row) => row.Number));
  return rows.filter((row) => {
    const linked = Array.isArray(row.LinkedEWs) ? (row.LinkedEWs as Row[]) : [];
    return !linked.some(
      (next) => ["Redirecting", "CargoReturn"].includes(String(next.OwnerDocumentType)) && numbers.has(next.Number),
    );
  });
}

function dateFromNow(days: number): string {
  return formatDate(new Date(Date.now() + days * DAY));
}

// Both methods are missing from the official docs and may wrap rows into data[0].result
async function fetchByPhone(method: "getIncomingDocumentsByPhone" | "getOutgoingDocumentsByPhone"): Promise<Row[]> {
  const data = await callApi("InternetDocument", method, {
    DateFrom: `${dateFromNow(-HISTORY_DAYS)} 00:00:00`,
    DateTo: `${dateFromNow(1)} 00:00:00`,
    Limit: "100",
  });
  return withoutSuperseded(Array.isArray(data[0]?.result) ? (data[0].result as Row[]) : data);
}

// Waybills created in the account that are not handed over yet
async function fetchCreated(): Promise<Row[]> {
  const rows = await callApi("InternetDocument", "getDocumentList", {
    DateTimeFrom: dateFromNow(-CREATED_DAYS),
    DateTimeTo: dateFromNow(1),
    GetFullList: "1",
  });
  return rows
    .filter((row) => String(row.StateId) === "1")
    .map((row) => ({
      ...row,
      Number: row.IntDocNumber,
      TrackingStatusCode: row.StateId,
      TrackingStatusName: row.StateName,
      CargoDescription: row.Description,
      CounterpartySenderDescription: row.SenderDescription,
      CounterpartyRecipientDescription: row.RecipientDescription,
      ScheduledDeliveryDate: row.ScheduledDeliveryDate || row.EstimatedDeliveryDate,
      DocumentCost: row.CostOnSite,
      DocumentWeight: row.Weight,
    }));
}

export async function fetchParcels(): Promise<{ parcels: Parcel[]; warnings: string[] }> {
  const warnings: string[] = [];
  const incoming = await fetchByPhone("getIncomingDocumentsByPhone");

  // Outgoing data only adds to the list, so its failure must not hide incoming parcels
  const optional = async (label: string, task: () => Promise<Row[]>) => {
    try {
      return await task();
    } catch (error) {
      warnings.push(`${label}: ${error instanceof Error ? error.message : String(error)}`);
      return [];
    }
  };
  const sent = await optional("Sent parcels", () => fetchByPhone("getOutgoingDocumentsByPhone"));
  const created = await optional("Created waybills", fetchCreated);

  const parcels = new Map<string, Parcel>();
  const add = (rows: Row[], direction: Direction) => {
    for (const row of rows) {
      const parcel = toParcel(row, direction);
      if (!parcels.has(parcel.number)) parcels.set(parcel.number, parcel);
    }
  };
  add(incoming, "incoming");
  add(sent, "outgoing");
  add(created, "outgoing");

  // Parcels announced by the sender but not handed over are missing from every list above
  {
    let pendingSent: Row[] = [];
    const pendingReceived = await optional("Open parcels", async () => {
      const pending = await fetchPending(await fetchOwnPhone(), new Set(parcels.keys()));
      pendingSent = pending.sent;
      return pending.received;
    });
    add(pendingReceived, "incoming");
    add(pendingSent, "outgoing");
  }

  return { parcels: [...parcels.values()], warnings };
}

// Older parcels move to the archive and leave the lists above
export async function fetchArchivedParcels(): Promise<Parcel[]> {
  const ownPhone = await fetchOwnPhone();
  const rows = await fetchArchive(ownPhone, ARCHIVE_DAYS);

  return rows.map((row) => {
    const sentByMe = row.TypeOfDocument === "Outgoing" || String(row.PhoneSender ?? "").replace(/\D/g, "") === ownPhone;
    return toParcel(row, sentByMe ? "outgoing" : "incoming");
  });
}
