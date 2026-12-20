import { getPreferenceValues } from "@raycast/api";
import { withCache } from "@raycast/utils";
import extractTranscript from "../transcript.js";
import { checkToolUrl } from "../lib/tool-url.js";

type Input = {
  /**
   * The URL of the video to get transcript from.
   */
  url: string;
  /**
   * The language code for the transcript (e.g., 'en', 'es', 'fr').
   * Defaults to 'en'. Local Voz fallback uses the spoken language instead.
   */
  language?: string;
};

export default async function tool(input: Input) {
  const { language = "en" } = input;
  const url = checkToolUrl(input.url);

  const cachedTranscript = withCache(extractTranscript);
  const { useVoz } = getPreferenceValues<Preferences>();
  const { transcript } = await cachedTranscript(url, language, useVoz);

  return transcript;
}
