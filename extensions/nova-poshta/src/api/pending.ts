import { callApi, Row } from "./client";
import { unwrapRows } from "./history";

// getStatusDocuments accepts up to 100 numbers per request
const BATCH_SIZE = 100;

// Numbers mentioned in the push notifications of the Nova Poshta app
async function fetchMentioned(phone: string): Promise<string[]> {
  const rows = unwrapRows(
    await callApi("LoyaltyUser", "getMessagesByPhone", { Phone: phone, Page: "1", Limit: "50", Language: "UA" }),
  );
  return rows.flatMap((row) => {
    const push = (row.Push ?? {}) as Row;
    const number = String(push.paramEWNumber || push.Number || "");
    return /^\d{14}$/.test(number) ? [number] : [];
  });
}

// Parcels not closed yet, including the ones the sender has not handed over.
// The list method comes from the Nova Poshta app and returns numbers only
export async function fetchPending(phone: string, known: Set<string>): Promise<{ sent: Row[]; received: Row[] }> {
  const open = unwrapRows(
    await callApi("LoyaltyUser", "getUnclosedDocumentsByPhone", { Phone: phone, Page: "1", Limit: "100" }),
  );
  const openTypes = new Map(
    open.filter((row) => row.Barcode).map((row) => [String(row.Barcode), String(row.DataType)]),
  );
  // Notifications are a second source in case the open list misses an announced parcel
  const mentioned = await fetchMentioned(phone).catch(() => []);
  const missing = [...new Set([...openTypes.keys(), ...mentioned])]
    .filter((number) => !known.has(number))
    .slice(0, BATCH_SIZE);
  if (missing.length === 0) return { sent: [], received: [] };

  const details = await callApi("TrackingDocument", "getStatusDocuments", {
    Documents: missing.map((number) => ({ DocumentNumber: number, Phone: phone })),
  });
  // A number known only from a notification counts while the parcel still waits to be handed over
  const rows = details
    .filter((row) => openTypes.has(String(row.Number)) || String(row.StatusCode) === "1")
    .map(fromTracking);
  const isSent = (row: Row) =>
    openTypes.get(String(row.Number)) === "Sender" || String(row.PhoneSender ?? "").replace(/\D/g, "") === phone;

  return { sent: rows.filter(isSent), received: rows.filter((row) => !isSent(row)) };
}

// Tracking uses its own field names, so they are mapped to the shape of the parcel lists
function fromTracking(row: Row): Row {
  return {
    ...row,
    TrackingStatusCode: row.StatusCode,
    TrackingStatusName: row.Status,
    CargoDescription: row.CargoDescriptionString,
    SenderName: row.SenderFullNameEW,
    RecipientFullName: row.RecipientFullName || row.RecipientFullNameEW,
    CitySenderDescription: row.CitySender,
    CityRecipientDescription: row.CityRecipient,
    SenderAddressDescription: row.WarehouseSender,
    RecipientAddressDescription: row.WarehouseRecipient,
    SettlmentAddressData: {
      SenderWarehouseRef: row.WarehouseSenderInternetAddressRef,
      SenderSettlementRef: row.RefSettlementSender,
      RecipientWarehouseRef: row.WarehouseRecipientRef,
      RecipientSettlementRef: row.RefSettlementRecipient,
      RecipientWarehouseNumber: row.WarehouseRecipientNumber,
    },
    DateTime: row.DateCreated,
    Cost: row.AnnouncedPrice,
  };
}
