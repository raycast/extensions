import { getPreferenceValues } from "@raycast/api";
import { searchWorkstreamMentions } from "../workstream-context.ts";
import type { Settings } from "../workstream.ts";

export default function search({ query }: { query: string }) {
  return searchWorkstreamMentions(getPreferenceValues<Settings>(), query);
}
