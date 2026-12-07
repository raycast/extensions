import { TimezoneBuddy } from "../interfaces/TimezoneBuddy";
import { getAvatarForBuddy } from "./getAvatarForBuddy";
import { generateGuid } from "./guid";

export type ParsedBuddyList = {
  buddies: TimezoneBuddy[];
  errors: string[];
};

// Match "america/new york" or "America/New_York" to the canonical "America/New_York".
function normalizeTz(tz: string) {
  return tz.trim().toLowerCase().replace(/\s+/g, "_");
}

/**
 * Parses one buddy per line: `Name, Timezone[, Twitter handle]`.
 * Tab-separated lines (pasted from a spreadsheet) work too.
 * Blank lines and lines starting with `#` are ignored.
 */
export function parseBuddyList(text: string, allTimezones: string[]): ParsedBuddyList {
  const tzLookup = new Map(allTimezones.map((tz) => [normalizeTz(tz), tz]));
  const buddies: TimezoneBuddy[] = [];
  const errors: string[] = [];

  text.split(/\r?\n/).forEach((rawLine, i) => {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) {
      return;
    }

    const [name = "", tzInput = "", handleInput = ""] = line
      .split(line.includes("\t") ? "\t" : ",")
      .map((part) => part.trim());

    if (!name) {
      errors.push(`Line ${i + 1}: missing name`);
      return;
    }

    const tz = tzLookup.get(normalizeTz(tzInput));
    if (!tz) {
      errors.push(`Line ${i + 1}: unknown timezone "${tzInput}"`);
      return;
    }

    const twitterHandle = handleInput.replace(/^@/, "");
    buddies.push({
      id: generateGuid(),
      name,
      twitter_handle: twitterHandle,
      tz,
      avatar: getAvatarForBuddy(name, twitterHandle),
    });
  });

  return { buddies, errors };
}

/** Serializes buddies in the same format `parseBuddyList` reads. */
export function formatBuddyList(buddies: TimezoneBuddy[]): string {
  return buddies.map((buddy) => [buddy.name, buddy.tz, buddy.twitter_handle].filter(Boolean).join(", ")).join("\n");
}
