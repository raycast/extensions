import { toPageName } from "@/utils/url";
import { logger } from "@chrismessina/raycast-logger";

const log = logger.child("[Fetch]");

/** Fetches a text document. Every request the extension makes goes through here, so it is logged. */
export async function fetchText(url: string): Promise<string> {
  const page = toPageName(url);
  log.log(`Requesting ${page}`);
  const done = log.time(page);

  try {
    const res = await fetch(url);

    if (!res.ok) {
      throw new Error(`Failed to fetch ${url} (${res.status} ${res.statusText})`);
    }

    const text = await res.text();
    done({ status: res.status, characters: text.length });
    return text;
  } catch (error) {
    log.error(`${page} failed`, { url }, error);
    throw error;
  }
}
