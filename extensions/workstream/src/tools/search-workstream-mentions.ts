import { getPreferenceValues } from "@raycast/api";
import { searchWorkstreamMentions } from "../workstream-context.ts";

export default function search({ query }: { query: string }) {
  return searchWorkstreamMentions(getPreferenceValues<Preferences>(), query);
}
