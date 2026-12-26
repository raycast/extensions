import { callApi, formatDate, Row } from "./client";

const DAY = 24 * 60 * 60 * 1000;
const PAGE_SIZE = 100;
const MAX_PAGES = 5;

export function period(days: number): Row {
  return {
    DateFrom: `${formatDate(new Date(Date.now() - days * DAY))} 00:00:00`,
    DateTo: `${formatDate(new Date(Date.now() + DAY))} 00:00:00`,
  };
}

export function unwrapRows(data: Row[]): Row[] {
  return data.flatMap((item) => (Array.isArray(item.result) ? (item.result as Row[]) : [item]));
}

// The account phone is taken from its sender contact, so the user never has to type it
export async function fetchOwnPhone(): Promise<string> {
  const [sender] = await callApi("Counterparty", "getCounterparties", { CounterpartyProperty: "Sender", Page: "1" });
  if (!sender) throw new Error("No sender counterparty on this account");

  const [contact] = await callApi("Counterparty", "getCounterpartyContactPersons", { Ref: sender.Ref, Page: "1" });
  const phone = String(contact?.Phones ?? "")
    .split(",")[0]
    .replace(/\D/g, "");
  if (!phone) throw new Error("No phone number on this account");
  return phone;
}

// Undocumented method used by the Nova Poshta app. Field names may differ from the active lists
export async function fetchArchive(phone: string, days: number): Promise<Row[]> {
  const rows = new Map<string, Row>();

  for (let page = 1; page <= MAX_PAGES; page++) {
    const batch = unwrapRows(
      await callApi("InternetDocument", "getArchiveDocumentsByPhone", {
        Phone: phone,
        ...period(days),
        Page: String(page),
        Limit: String(PAGE_SIZE),
      }),
    );
    const before = rows.size;
    for (const row of batch) {
      const number = row.Number ?? row.IntDocNumber ?? row.Barcode;
      if (!number) continue;
      rows.set(String(number), {
        ...row,
        Number: number,
        TrackingStatusCode: row.TrackingStatusCode ?? row.StatusCode ?? row.StateId,
        TrackingStatusName: row.TrackingStatusName ?? row.Status ?? row.StateName,
        CargoDescription: row.CargoDescription ?? row.CargoDescriptionString ?? row.Description,
        CitySenderDescription: row.CitySenderDescription ?? row.CitySender,
        CityRecipientDescription: row.CityRecipientDescription ?? row.CityRecipient,
      });
    }
    // Stop on the last page, or if the API ignores Page and repeats itself
    if (batch.length < PAGE_SIZE || rows.size === before) break;
  }

  return [...rows.values()];
}
