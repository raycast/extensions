import { getPreferenceValues, LocalStorage } from "@raycast/api";
import { randomUUID } from "node:crypto";
import { getCloudSessions } from "./cloud";
import { Printer, PrinterSettings } from "./types";

const PRINTER_KEY_PREFIX = "printer:";
const LEGACY_PRINTER_ID = "legacy";
const LEGACY_PRINTER_KEY = `${PRINTER_KEY_PREFIX}${LEGACY_PRINTER_ID}`;

export async function getPrinters(): Promise<Printer[]> {
  const [items, sessions] = await Promise.all([
    LocalStorage.allItems<Record<string, LocalStorage.Value>>(),
    getCloudSessions(),
  ]);
  const printers: Printer[] = [];

  for (const [key, value] of Object.entries(items)) {
    if (key.startsWith(PRINTER_KEY_PREFIX) && typeof value === "string") {
      try {
        const settings: PrinterSettings = JSON.parse(value);
        const id = key.slice(PRINTER_KEY_PREFIX.length);
        printers.push({
          ...settings,
          id,
          cloud:
            settings.connection === "cloud" && settings.cloudUsername ? sessions[settings.cloudUsername] : undefined,
        });
      } catch {
        throw new Error("A saved printer configuration could not be read.");
      }
    }
  }

  // Read existing preferences until the legacy printer is edited or removed.
  if (items[LEGACY_PRINTER_KEY] === undefined) {
    const legacy = getPreferenceValues<Preferences>();
    const ipAddress = legacy.ipAddress?.trim();
    const accessCode = legacy.accessCode?.trim();
    const serialNumber = legacy.serialNumber?.trim();
    if (ipAddress && accessCode && serialNumber) {
      printers.push({
        id: LEGACY_PRINTER_ID,
        name: "Bambu Lab Printer",
        ipAddress,
        accessCode,
        serialNumber,
        useAmsDefault: legacy.useAmsDefault ?? false,
      });
    }
  }

  return printers.sort((a, b) => a.name.localeCompare(b.name) || a.serialNumber.localeCompare(b.serialNumber));
}

export async function savePrinter(settings: PrinterSettings, id?: string): Promise<void> {
  const printers = await getPrinters();
  if (id && !printers.some((printer) => printer.id === id)) {
    throw new Error("This printer has been removed.");
  }
  if (
    printers.some(
      (printer) => printer.id !== id && printer.serialNumber.toUpperCase() === settings.serialNumber.toUpperCase(),
    )
  ) {
    throw new Error("A printer with this serial number is already configured.");
  }

  await LocalStorage.setItem(`${PRINTER_KEY_PREFIX}${id ?? randomUUID()}`, JSON.stringify(settings));
}

export async function removePrinter(id: string): Promise<void> {
  if (id === LEGACY_PRINTER_ID) {
    // Remember the removal so the old preferences do not restore the printer.
    await LocalStorage.setItem(LEGACY_PRINTER_KEY, false);
  } else {
    await LocalStorage.removeItem(`${PRINTER_KEY_PREFIX}${id}`);
  }
}
