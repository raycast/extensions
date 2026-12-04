import type { SiteData } from "./types";
import { formatCompactPower } from "./format";

interface PowerStat {
  title: string;
  value: string;
  fraction?: number;
}

export function powerFlowStats(site: SiteData): PowerStat[] {
  const stats: PowerStat[] = [];
  for (const [title, watts] of [
    ["Solar", site.P_PV],
    ["Grid", site.P_Grid],
    ["Home", site.P_Load],
  ] as const) {
    if (typeof watts !== "number" || !Number.isFinite(watts)) continue;
    const sign = title === "Grid" && watts !== 0 ? (watts < 0 ? "−" : "+") : "";
    stats.push({ title, value: sign + formatCompactPower(watts) });
  }
  const charge = site.StateOfCharge_Relative;
  if (typeof charge === "number" && Number.isFinite(charge) && charge >= 0 && charge <= 100) {
    stats.push({ title: "Battery", value: `${Math.round(charge)}%`, fraction: charge / 100 });
  }
  return stats;
}
