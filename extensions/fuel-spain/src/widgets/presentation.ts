import type { Fuel, RankedStation } from "../core";

export const shortFuel: Record<Fuel, string> = {
  g95: "G95",
  g98: "G98",
  diesel: "Diesel A",
  premium: "Diesel+",
  glp: "LPG",
};

// Keep short acronyms (BP, Q8, AVIA's original label in the tooltip).
export function compactBrand(name: string): string {
  return name === name.toLocaleUpperCase("es-ES")
    ? name.replace(
        /\p{L}{4,}/gu,
        (word) => word[0] + word.slice(1).toLocaleLowerCase("es-ES"),
      )
    : name;
}

export function distanceLabel(km: number): string {
  return `${km.toFixed(1).replace(".", ",")} km`;
}

export function updateTime(fetchedAt: number): string {
  return new Intl.DateTimeFormat("es-ES", {
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(fetchedAt));
}

export function stationTooltip(
  station: RankedStation,
  fuelLabel: string,
  data: { date: string; fetchedAt: number; stale: boolean },
): string {
  return [
    `${station.name} · ${station.municipality}`,
    station.address,
    `${fuelLabel} · ${distanceLabel(station.distance)} straight-line distance`,
    `Ministry data: ${data.date}`,
    `Fetched: ${new Date(data.fetchedAt).toLocaleString("es-ES")}`,
    data.stale ? "Offline · cached data" : "",
  ]
    .filter(Boolean)
    .join(" · ");
}
