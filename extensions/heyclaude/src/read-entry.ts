import { Cache, getPreferenceValues } from "@raycast/api";
import { readEntryMention } from "./ai-mentions";
import { resolveConfiguredFeedUrl } from "./feed";

type Input = {
  /** The `uri` of an entry the HeyClaude mention search returned. */
  uri: string;
};

const cache = new Cache();

/**
 * Reads a mentioned HeyClaude entry as Markdown for Raycast AI.
 */
export default async function (input: Input): Promise<string> {
  return readEntryMention({
    uri: input.uri,
    cache,
    feedUrl: resolveConfiguredFeedUrl(
      getPreferenceValues<{ feedUrlOverride?: string }>(),
    ),
  });
}
