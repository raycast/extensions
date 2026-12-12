import { APP_URL, createLink } from "../api";
import { needsWebApp } from "../quick";
import { withAccessToken } from "@raycast/utils";
import { fupiAuth } from "../auth";

type Input = {
  /**
   * The full http or https address to shorten.
   *
   * @example https://www.raycast.com/store
   */
  url: string;
  /**
   * A custom ending for the short link, the part after the slash. Lowercase letters, numbers and dashes. Only set this when the user asks for a specific ending; it is a paid feature.
   */
  key?: string;
  /**
   * The short domain to use. Only set this when the user names one; use the list-domains tool to see which domains they can use.
   */
  domain?: string;
  /**
   * A private note about the link.
   */
  note?: string;
};

/**
 * Makes a new short link with Fupi and returns it. short_url is the link to give the user.
 */
async function tool(input: Input) {
  try {
    return await createLink(input);
  } catch (e) {
    if (!needsWebApp(e, input)) throw e;
    // Fupi asked for a human check, which only the web app can show.
    return {
      created: false,
      reason:
        "Fupi asked for a quick human check before making this link. Give the user this address to finish in the Fupi web app.",
      finish_in_web_app: `${APP_URL}/?url=${encodeURIComponent(input.url)}`,
    };
  }
}

export default withAccessToken(fupiAuth)(tool);
