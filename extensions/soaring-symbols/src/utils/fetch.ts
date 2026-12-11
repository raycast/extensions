import { Cache, showToast, Toast } from "@raycast/api";
import { type Airline, type Alliance, listAirlines, listAlliances } from "soaring-symbols";
import {
  airlinesUrl,
  alliancesUrl,
  isAirlineList,
  isAllianceList,
  isLineRelease,
  RESOLVE_URL,
  setDataVersion,
} from "./airlines";

const cache = new Cache();
const VERSION_KEY = "data-version";

// Images load from the release the last list came from, so the list
// useCachedPromise shows at launch points at the right files
setDataVersion(cache.get(VERSION_KEY));

// The release the line points at now, or undefined when jsDelivr can't say.
// Asked once per launch: both lists load from the same release.
let resolving: Promise<string | undefined> | undefined;
const resolveRelease = () => (resolving ??= askRelease());

const askRelease = async (): Promise<string | undefined> => {
  try {
    const res = await fetch(RESOLVE_URL);
    if (!res.ok) return undefined;
    const { version } = (await res.json()) as { version?: unknown };

    return isLineRelease(version) ? version : undefined;
  } catch {
    return undefined;
  }
};

// The latest airlines of the extension's release line, read from that exact
// release. Throws when the list can't be loaded (offline, CDN error) or isn't
// a usable list (see isAirlineList).
const loadAirlines = async (): Promise<Airline[]> => {
  const release = await resolveRelease();
  const res = await fetch(airlinesUrl(release));
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  if (!isAirlineList(data)) throw new Error("Unexpected airlines.json shape");

  setDataVersion(release);
  if (release) cache.set(VERSION_KEY, release);
  else cache.remove(VERSION_KEY);

  return data;
};

// The list bundled with the extension, whose files are in every release of
// the line
const bundledAirlines = (): Airline[] => {
  setDataVersion();
  cache.remove(VERSION_KEY);

  return listAirlines();
};

// The latest airlines, or the bundled list when they can't be loaded, so the
// commands always have something to show
export const fetchAirlines = async (): Promise<Airline[]> => {
  try {
    return await loadAirlines();
  } catch (error) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Showing the bundled airline list",
      message: `Couldn't load the latest one: ${String(error)}`,
    });

    return bundledAirlines();
  }
};

// The same, quietly, for widgets: they can't show a toast while they load,
// and a card from the bundled list beats an error
export const fetchAirlinesQuietly = async (): Promise<Airline[]> => {
  try {
    return await loadAirlines();
  } catch {
    return bundledAirlines();
  }
};

// The alliances of the same release, or the bundled list when they can't be
// loaded. Quietly: the airline list already says when the data is stale.
export const fetchAlliances = async (): Promise<Alliance[]> => {
  try {
    const release = await resolveRelease();
    const res = await fetch(alliancesUrl(release));
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (!isAllianceList(data)) throw new Error("Unexpected alliances.json shape");

    return data;
  } catch {
    return listAlliances();
  }
};

export const getSVGContent = async (url: string) => {
  const res = await fetch(url);
  if (!res.ok) throw new Error("Failed to fetch SVG");

  return res.text();
};
