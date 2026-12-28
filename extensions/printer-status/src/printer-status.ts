import { Color, Icon } from "@raycast/api";
import type { PrinterStats } from "./snmp-client";

const STATUSES: Record<string, { label: string; icon: Icon; tintColor: Color }> = {
  idle: { label: "Ready", icon: Icon.CheckCircle, tintColor: Color.Green },
  printing: { label: "Printing", icon: Icon.Print, tintColor: Color.Blue },
  warmup: { label: "Warming Up", icon: Icon.Clock, tintColor: Color.Orange },
  // Printers report "other" in power save as well as during a fault, so it isn't shown as ready.
  other: { label: "Standby or Unavailable", icon: Icon.Moon, tintColor: Color.SecondaryText },
};

// Alerts that stop the printer, whatever general status it reports. Low supplies don't.
const BLOCKING_ALERTS = [
  "Out of paper",
  "Out of toner",
  "Door open",
  "Paper jam",
  "Offline",
  "Supply missing",
  "Output tray full",
];

// These only stop the printer when it also leaves its idle or printing status. Another tray may still work, for example.
const BLOCKING_ALERTS_WHEN_OTHER = [
  "Service requested",
  "Input tray missing",
  "Output tray missing",
  "Input tray empty",
];

/** Text returned by a custom status OID, or null for the standard statuses. */
const getCustomStatus = (printerGeneralStatus: string | null): string | null => {
  if (!printerGeneralStatus || printerGeneralStatus === "unknown" || Object.hasOwn(STATUSES, printerGeneralStatus)) {
    return null;
  }
  return printerGeneralStatus.replace(/\s+/g, " ").trim() || null;
};

export const getPrinterStatus = ({ printerGeneralStatus, alerts }: PrinterStats) => {
  const customStatus = getCustomStatus(printerGeneralStatus);
  const isBlocked = alerts.some(
    (alert) =>
      BLOCKING_ALERTS.includes(alert) ||
      (printerGeneralStatus === "other" && BLOCKING_ALERTS_WHEN_OTHER.includes(alert)),
  );
  if (isBlocked) {
    const label = customStatus ? `Needs Attention: ${customStatus}` : "Needs Attention";
    return { label, icon: Icon.Warning, tintColor: Color.Red };
  }
  if (customStatus) {
    return /error|jam/i.test(customStatus)
      ? { label: customStatus, icon: Icon.Warning, tintColor: Color.Red }
      : { label: customStatus, icon: Icon.Info, tintColor: Color.SecondaryText };
  }
  if (printerGeneralStatus && Object.hasOwn(STATUSES, printerGeneralStatus)) return STATUSES[printerGeneralStatus];
  return { label: "Status Unknown", icon: Icon.QuestionMarkCircle, tintColor: Color.SecondaryText };
};
