import { Tool, getPreferenceValues } from "@raycast/api";
import { openUrlInPrivateTab, openUrlInSearch } from "../lib/browser";
import { SearchEngineId } from "../lib/constants";
import { readBrowserSettings } from "../lib/data";
import { buildNavigableUrl, looksLikeUrl } from "../lib/utils";

type Input = {
  /** An HTTP(S) website URL or web search query to open in Search Browser. */
  urlOrQuery: string;
  /** Set to true only when the user asks to open in a private, incognito, or safe tab (private browsing). */
  privateTab?: boolean;
};

function resolveSafeHttpTarget(rawInput: string) {
  const preferences = getPreferenceValues<Preferences>();
  const settings = looksLikeUrl(rawInput) ? null : readBrowserSettings();
  const result = buildNavigableUrl(rawInput, preferences.searchEngine as SearchEngineId | undefined, settings);
  if (!/^https?:\/\//i.test(result.url)) {
    throw new Error("Only http:// and https:// URLs or web search queries are allowed.");
  }
  return result;
}

export const confirmation: Tool.Confirmation<Input> = async (input) => {
  const raw = input.urlOrQuery?.trim() || "";
  const target = raw ? resolveSafeHttpTarget(raw) : null;
  const isPrivate = Boolean(input.privateTab);
  const modeSuffix = isPrivate ? " in a Private Tab" : "";
  return {
    message: target?.isSearch
      ? `Search ${target.engineName}${modeSuffix} in Search Browser?`
      : `Open this URL${modeSuffix} in Search Browser?`,
    info: [
      { name: "Destination", value: target?.url ?? raw },
      ...(isPrivate ? [{ name: "Mode", value: "Private Tab (Incognito)" }] : []),
      ...(target?.isSearch ? [{ name: "Search Engine", value: target.engineName }] : []),
    ],
  };
};

export default async function tool(input: Input) {
  const raw = input.urlOrQuery?.trim();
  if (!raw) {
    return { opened: false, error: "A URL or search query is required." };
  }

  const isPrivate = Boolean(input.privateTab);
  const { url, isSearch, engineName } = resolveSafeHttpTarget(raw);
  if (isPrivate) {
    await openUrlInPrivateTab(url);
  } else {
    await openUrlInSearch(url);
  }

  return {
    opened: true,
    url,
    isSearch,
    ...(isPrivate ? { privateTab: true } : {}),
    engine: isSearch ? engineName : undefined,
  };
}
