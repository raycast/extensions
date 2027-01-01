export const fuels = {
  g95: ["Gasoline 95 E5", "Precio Gasolina 95 E5"],
  g98: ["Gasoline 98 E5", "Precio Gasolina 98 E5"],
  diesel: ["Diesel A", "Precio Gasoleo A"],
  premium: ["Premium diesel", "Precio Gasoleo Premium"],
  glp: ["LPG", "Precio Gases licuados del petróleo"],
} as const;
export type Fuel = keyof typeof fuels;
export function resolveFuel(value: unknown): Fuel {
  return typeof value === "string" && Object.hasOwn(fuels, value)
    ? (value as Fuel)
    : "g95";
}
export type Point = { lat: number; lon: number };
export type Station = Point & {
  id: string;
  name: string;
  address: string;
  municipality: string;
  province: string;
  schedule: string;
  prices: Partial<Record<Fuel, number>>;
  publicSale: boolean;
};
export type Dataset = { date: string; stations: Station[]; fetchedAt: number };
export type RankedStation = Station & { price: number; distance: number };
export const normalize = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
export function number(value: unknown): number {
  if (typeof value !== "string" && typeof value !== "number") return NaN;
  if (String(value).trim() === "") return NaN;
  return Number(String(value).trim().replace(",", "."));
}
export function parseDataset(raw: unknown, now = Date.now()): Dataset {
  if (!raw || typeof raw !== "object")
    throw new Error("Invalid response from the ministry.");
  const data = raw as {
    Fecha?: string;
    ResultadoConsulta?: string;
    ListaEESSPrecio?: Record<string, unknown>[];
  };
  if (
    !Array.isArray(data.ListaEESSPrecio) ||
    !data.ListaEESSPrecio.length ||
    (data.ResultadoConsulta && data.ResultadoConsulta !== "OK")
  )
    throw new Error("The ministry returned no fuel stations.");
  const stations = data.ListaEESSPrecio.flatMap((r): Station[] => {
    const str = (key: string) => String(r[key] ?? "").trim();
    const lat = number(r.Latitud),
      lon = number(r["Longitud (WGS84)"]);
    if (
      !str("IDEESS") ||
      !str("Municipio") ||
      !Number.isFinite(lat) ||
      !Number.isFinite(lon) ||
      Math.abs(lat) > 90 ||
      Math.abs(lon) > 180 ||
      (lat === 0 && lon === 0)
    )
      return [];
    const prices: Station["prices"] = {};
    for (const key of Object.keys(fuels) as Fuel[]) {
      const p = number(r[fuels[key][1]]);
      if (Number.isFinite(p) && p > 0) prices[key] = p;
    }
    return [
      {
        id: str("IDEESS"),
        name: str("Rótulo") || "Fuel station",
        address: str("Dirección"),
        municipality: str("Municipio"),
        province: str("Provincia"),
        schedule: str("Horario"),
        lat,
        lon,
        prices,
        publicSale: str("Tipo Venta").toUpperCase() === "P",
      },
    ];
  });
  if (!stations.length) throw new Error("No stations have valid coordinates.");
  return { date: data.Fecha || "Not provided", stations, fetchedAt: now };
}
export function distance(a: Point, b: Point): number {
  const rad = Math.PI / 180;
  const x =
    Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 +
    Math.cos(a.lat * rad) *
      Math.cos(b.lat * rad) *
      Math.sin(((b.lon - a.lon) * rad) / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(Math.min(1, x)));
}
export function rank(data: Dataset, prefs: Preferences, fuel: Fuel) {
  const coords = prefs.coordinates?.trim();
  let center: Point;
  if (coords) {
    const parts = coords.split(",").map(number);
    if (
      parts.length !== 2 ||
      !parts.every(Number.isFinite) ||
      Math.abs(parts[0]) > 90 ||
      Math.abs(parts[1]) > 180
    )
      throw new Error(
        "Invalid coordinates. Enter latitude, longitude using decimal points.",
      );
    center = { lat: parts[0], lon: parts[1] };
  } else {
    const local = data.stations.filter(
      (s) =>
        normalize(s.municipality) === normalize(prefs.municipality) &&
        normalize(s.province)
          .split(/\s*[/–-]\s*/)
          .includes(normalize(prefs.province)),
    );
    if (!local.length)
      throw new Error(
        "Municipality and province not found. Check their official names or enter coordinates.",
      );
    center = {
      lat: local.reduce((sum, s) => sum + s.lat, 0) / local.length,
      lon: local.reduce((sum, s) => sum + s.lon, 0) / local.length,
    };
  }
  const radius = number(prefs.radius || "5");
  if (!(radius > 0 && radius <= 100))
    throw new Error("The radius must be greater than 0 and at most 100 km.");
  const stations = data.stations
    .flatMap((s): RankedStation[] => {
      const price = s.prices[fuel];
      if (!s.publicSale || price === undefined) return [];
      const km = distance(center, s);
      return km <= radius ? [{ ...s, price, distance: km }] : [];
    })
    .sort((a, b) => a.price - b.price || a.distance - b.distance);
  return {
    stations,
    center,
    origin: coords
      ? "Configured location"
      : `${prefs.municipality} (approximate center)`,
  };
}
export const euro = (value: number, decimals = 2) =>
  `${value.toLocaleString("es-ES", { minimumFractionDigits: decimals, maximumFractionDigits: decimals })} €`;
export const mapsUrl = (s: Point) =>
  `https://maps.apple.com/?daddr=${s.lat},${s.lon}&dirflg=d`;
export function savings(
  liters: number,
  reference: number,
  target: number,
  extraKm = 0,
  consumption = 0,
) {
  if (
    ![liters, reference, target, extraKm, consumption].every(Number.isFinite) ||
    liters <= 0 ||
    reference <= 0 ||
    target <= 0 ||
    extraKm < 0 ||
    consumption < 0
  )
    throw new Error("Enter valid positive values.");
  const cost = liters * target,
    gross = liters * (reference - target),
    travel = ((extraKm * consumption) / 100) * target;
  return { cost, gross, travel, net: gross - travel };
}
