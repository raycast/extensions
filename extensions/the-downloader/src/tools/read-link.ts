import { linkTextForAI } from "../lib/link-chat.js";
import { loadLinkContext } from "../lib/link-loader.js";
import { settleOnStart } from "../lib/jobs/env.js";
import { addSpokenText, transcribesUnasked, unaskedMaxSeconds, withRememberedSpeech } from "../lib/local-speech.js";

type Input = {
  /**
   * The link: a video (YouTube, TikTok, X, Vimeo…), a social post (Instagram, Reddit, Pinterest…) or any web page or article.
   */
  url: string;
  /**
   * For videos only: the caption language code (e.g. 'en', 'es', 'pt-BR').
   * Leave empty for the video's own language, falling back to English.
   */
  language?: string;
};

/** Longer than this, an answer without the transcript is worth more than waiting for it. */
const TRANSCRIBE_MAX_MS = 4 * 60_000;

/** A BCP-47-ish language tag: `en`, `es`, `en-US`, `pt-BR`. */
const LANGUAGE_RE = /^[a-z]{2,3}(-([A-Za-z]{2,4}|\d{3})){0,2}$/;

/**
 * Read what a link says — use it to summarize or answer questions about it. It
 * includes the link's details and statistics, so get-link-info isn't needed
 * as well. Returns the details followed by the text: a video's transcript with one
 * `[m:ss]` timestamped line per ~30 seconds, a post's caption, or an
 * article's text. Shares Chat About Link's cache, so asking about the same
 * link again is instant. Refuses local and private network addresses.
 */
export default async function tool(input: Input) {
  // Downloads that finished while no command was open: recorded and counted now, without holding up this tool.
  void settleOnStart();
  const language = input.language && LANGUAGE_RE.test(input.language) ? input.language : "auto";
  // loadLinkContext rejects anything that isn't an http(s) link before a tool runs.
  // Pages that refuse apps or have no text fall back to the Internet Archive's copy, labelled as such.
  const read = withRememberedSpeech(await loadLinkContext(input.url, { language, archiveFallback: true }), {
    person: false,
  });
  // A video without captions, or a reel: what is said in it, where that is quick and the person turned it on. Without
  // their login, like every read of a video for the AI, and never worth failing over.
  const spoken = (await transcribesUnasked(read))
    ? await addSpokenText(read, {
        signal: AbortSignal.timeout(TRANSCRIBE_MAX_MS),
        maxSeconds: unaskedMaxSeconds(),
        login: false,
      }).catch(() => read)
    : read;
  return linkTextForAI(spoken);
}
