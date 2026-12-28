import { execFile } from "child_process";
import { existsSync } from "fs";
import { promisify } from "util";
import { formatStationNames } from "./station-format";

const execFileAsync = promisify(execFile);

const CITYBIKES_API = "https://api.citybik.es/v2/";
const REQUEST_TIMEOUT_MS = 15000;

function getErrorCode(err: unknown): string | number | undefined {
  if (typeof err !== "object" || err === null) return undefined;
  if (!("code" in err)) return undefined;
  const code = (err as { code?: unknown }).code;
  if (typeof code === "string" || typeof code === "number") return code;
  return undefined;
}

export interface StationExtra {
  uid?: string | number;
  online?: boolean;
  normal_bikes?: number;
  ebikes?: number;
  has_ebikes?: boolean;
}

export interface Station {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  free_bikes: number;
  /** Null when the network does not report docks for this station. */
  empty_slots: number | null;
  timestamp: string;
  extra: StationExtra;
}

export interface CityBikesNetwork {
  id: string;
  name?: string;
  href?: string;
  location?: {
    city?: string;
    country?: string;
    latitude?: number;
    longitude?: number;
  };
}

/** The station fields that CityBikes sends. Networks fill different parts of `extra`. */
interface ApiStation {
  id?: string;
  name?: string;
  latitude?: number;
  longitude?: number;
  timestamp?: string;
  free_bikes?: number | null;
  empty_slots?: number | null;
  extra?: {
    uid?: string | number;
    online?: boolean;
    renting?: number | boolean;
    status?: string;
    normal_bikes?: number;
    has_ebikes?: boolean;
    ebikes?: number;
  };
}

/** Gets JSON from the CityBikes API. The error message says what failed, for the toast. */
async function fetchCityBikes<T>(path: string, what: string): Promise<T> {
  let response: Response;
  try {
    response = await fetch(CITYBIKES_API + path, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
  } catch (error) {
    const timedOut = error instanceof Error && error.name === "TimeoutError";
    throw new Error(timedOut ? `CityBikes did not answer in time (${what}).` : "No connection to CityBikes.");
  }
  if (!response.ok) {
    throw new Error(`CityBikes returned HTTP ${response.status} (${what}).`);
  }
  try {
    return (await response.json()) as T;
  } catch (error) {
    const timedOut = error instanceof Error && error.name === "TimeoutError";
    throw new Error(
      timedOut
        ? `CityBikes did not answer in time (${what}).`
        : `CityBikes sent data that is not valid JSON (${what}).`,
    );
  }
}

/** The networks that CityBikes lists, for the network picker. */
export async function getNetworks(): Promise<CityBikesNetwork[]> {
  const data = await fetchCityBikes<{ networks?: CityBikesNetwork[] }>(
    "networks?fields=id,name,href,location",
    "networks",
  );
  if (!Array.isArray(data.networks)) throw new Error("CityBikes sent no network list.");
  return data.networks.filter((network) => typeof network?.id === "string" && network.id.trim() !== "");
}

const OFFLINE_STATUS = /closed|offline|inactive|maintenance|out of service|not in service/i;

/**
 * Networks report a closed station in different ways: `online: false`, `renting: 0`, or a `status` text.
 * Any one of these marks the station as offline. Without them, the station counts as online.
 */
export function isStationOnline(extra: ApiStation["extra"] = {}): boolean {
  if (extra.online === false) return false;
  if (extra.renting !== undefined && extra.renting !== null && !Number(extra.renting)) return false;
  if (typeof extra.status === "string" && OFFLINE_STATUS.test(extra.status)) return false;
  return true;
}

/** The stations of one network, with clean names and the counts split into regular bikes and e-bikes. */
export async function getStations(networkId: string): Promise<Station[]> {
  const id = networkId?.trim();
  if (!id) throw new Error("No network selected. Choose a CityBikes network first.");
  const data = await fetchCityBikes<{ network?: { stations?: ApiStation[] } }>(
    `networks/${encodeURIComponent(id)}`,
    "stations",
  );
  const stations = data.network?.stations;
  if (!Array.isArray(stations)) throw new Error("CityBikes sent no station list.");

  const names = formatStationNames(stations.map((station) => station.name ?? "Unknown Station"));
  return stations
    .map((station, index): Station => {
      const extra = station.extra ?? {};
      const freeBikes = station.free_bikes ?? 0;
      const ebikes = extra.ebikes ?? 0;
      return {
        id: String(station.id ?? extra.uid ?? ""),
        name: names[index],
        latitude: station.latitude ?? 0,
        longitude: station.longitude ?? 0,
        free_bikes: freeBikes,
        empty_slots: typeof station.empty_slots === "number" ? station.empty_slots : null,
        timestamp: station.timestamp ?? "",
        extra: {
          uid: extra.uid,
          online: isStationOnline(extra),
          normal_bikes: extra.normal_bikes ?? Math.max(0, freeBikes - ebikes),
          ebikes,
          has_ebikes: extra.has_ebikes ?? ebikes > 0,
        },
      };
    })
    .filter((station) => station.id !== "");
}

export const CORE_LOCATION_INSTALL_COMMAND = "brew install --cask corelocationcli";

/** Thrown when CoreLocationCLI is not installed. The list offers to copy the install command. */
export class CoreLocationCLIMissingError extends Error {
  constructor() {
    super(`Install CoreLocationCLI with "${CORE_LOCATION_INSTALL_COMMAND}", or set your location manually.`);
    this.name = "CoreLocationCLIMissingError";
  }
}

const CORE_LOCATION_PATHS = [
  "/opt/homebrew/bin/CoreLocationCLI", // Apple Silicon Homebrew
  "/usr/local/bin/CoreLocationCLI", // Intel Homebrew
  "/Applications/CoreLocationCLI.app/Contents/MacOS/CoreLocationCLI",
];

const LOCATION_SERVICES_HELP =
  "Turn on Wi-Fi and Location Services (System Settings > Privacy & Security > Location Services).";

const GATEKEEPER_HELP =
  "macOS blocked CoreLocationCLI. Allow it in System Settings > Privacy & Security, then try again.";

function findCoreLocationCLI(): string {
  const path = CORE_LOCATION_PATHS.find((candidate) => existsSync(candidate));
  if (!path) throw new CoreLocationCLIMissingError();
  return path;
}

/** A number from the output. A missing or empty value is not a number: `Number(null)` and `Number("")` give 0. */
function toCoordinate(value: unknown): number {
  if (typeof value === "number") return value;
  if (typeof value === "string" && value.trim() !== "") return Number(value);
  return NaN;
}

/** Reads `{ latitude, longitude }` from the JSON output, or from the plain "lat lon" output. */
export function parseCoreLocationOutput(output: string): { latitude: number; longitude: number } {
  let latitude: number;
  let longitude: number;
  try {
    const data = JSON.parse(output) as { latitude?: string | number; longitude?: string | number };
    latitude = toCoordinate(data?.latitude);
    longitude = toCoordinate(data?.longitude);
  } catch {
    const [first, second] = output.trim().split(/\s+/);
    latitude = toCoordinate(first);
    longitude = toCoordinate(second);
  }
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    throw new Error("CoreLocationCLI did not return a location.");
  }
  if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) {
    throw new Error("CoreLocationCLI returned coordinates out of range.");
  }
  return { latitude, longitude };
}

/**
 * Gets the current location with CoreLocationCLI (https://github.com/fulldecent/corelocationcli).
 * The extension does not install it: the error tells the user how.
 */
export async function getCurrentLocation(): Promise<{ latitude: number; longitude: number }> {
  const path = findCoreLocationCLI();
  let output: string;
  try {
    const { stdout } = await execFileAsync(path, ["--json"], { timeout: 15000 });
    output = stdout.trim();
  } catch (error) {
    const code = getErrorCode(error);
    const message = error instanceof Error ? error.message : String(error);
    if (code === "ENOENT") throw new CoreLocationCLIMissingError();
    if (code === "EACCES" || /not permitted|cannot be opened|damaged/i.test(message)) throw new Error(GATEKEEPER_HELP);
    if ((error as { killed?: boolean }).killed || code === "ETIMEDOUT") {
      throw new Error(`The location request timed out. ${LOCATION_SERVICES_HELP}`);
    }
    throw new Error(`CoreLocationCLI failed. ${LOCATION_SERVICES_HELP}`);
  }
  // CoreLocationCLI writes its errors to stdout.
  if (/kCLErrorDomain|error \d/i.test(output)) {
    throw new Error(`Location Services could not find your location. ${LOCATION_SERVICES_HELP}`);
  }
  return parseCoreLocationOutput(output);
}
