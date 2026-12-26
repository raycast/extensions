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
const BLOCKING_ALERTS = ["Out of paper", "Out of toner", "Door open", "Paper jam", "Offline"];

export const getPrinterStatus = ({ printerGeneralStatus, alerts }: PrinterStats) => {
  // A service request only stops the printer when it also leaves its idle or printing status.
  const isBlocked = alerts.some(
    (alert) => BLOCKING_ALERTS.includes(alert) || (alert === "Service requested" && printerGeneralStatus === "other"),
  );
  if (isBlocked) {
    return { label: "Needs Attention", icon: Icon.Warning, tintColor: Color.Red };
  }
  return (
    STATUSES[printerGeneralStatus ?? ""] ?? {
      label: "Status Unknown",
      icon: Icon.QuestionMarkCircle,
      tintColor: Color.SecondaryText,
    }
  );
};
