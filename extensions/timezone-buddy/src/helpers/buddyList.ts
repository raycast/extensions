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
 * Splits one row on `delimiter`. A field wrapped in double quotes may contain the delimiter,
 * and `""` inside it stands for a literal quote (the same rules as CSV and spreadsheet copies).
 */
function splitRow(line: string, delimiter: string): string[] {
  const fields: string[] = [];
  let i = 0;

  while (i <= line.length) {
    while (line[i] === " ") i++;

    let field = "";
    if (line[i] === '"') {
      i++;
      while (i < line.length) {
        if (line[i] === '"' && line[i + 1] === '"') {
          field += '"';
          i += 2;
        } else if (line[i] === '"') {
          i++;
          break;
        } else {
          field += line[i++];
        }
      }
      // Ignore anything between the closing quote and the next delimiter.
      while (i < line.length && line[i] !== delimiter) i++;
    } else {
      const end = line.indexOf(delimiter, i);
      field = line.slice(i, end === -1 ? line.length : end).trim();
      i = end === -1 ? line.length : end;
    }

    fields.push(field);
    i++; // skip the delimiter
  }

  return fields;
}

// Accept any zone the runtime recognizes (e.g. "Etc/GMT+5"), even if it isn't in the dropdown list.
function resolveTz(tz: string): string | undefined {
  try {
    return new Intl.DateTimeFormat("en-US", { timeZone: tz.trim() }).resolvedOptions().timeZone;
  } catch {
    return undefined;
  }
}

/** Quotes a field when it would otherwise be misread on import. */
function escapeField(value: string): string {
  return /[",\t]|^#|^\s|\s$/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

/**
 * Parses one buddy per line: `Name, Timezone[, Twitter handle]`.
 * Tab-separated lines (pasted from a spreadsheet) work too, and a name that contains
 * a comma can be wrapped in double quotes: `"Smith, John", Europe/London`.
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

    const [name = "", tzInput = "", handleInput = ""] = splitRow(line, line.includes("\t") ? "\t" : ",");

    if (!name) {
      errors.push(`Line ${i + 1}: missing name`);
      return;
    }

    const tz = tzLookup.get(normalizeTz(tzInput)) ?? resolveTz(tzInput);
    if (!tz) {
      errors.push(`Line ${i + 1}: unknown timezone "${tzInput}"`);
      return;
    }

    const twitterHandle = handleInput.trim().replace(/^@/, "");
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
  return buddies
    .map((buddy) => [escapeField(buddy.name), buddy.tz, buddy.twitter_handle].filter(Boolean).join(", "))
    .join("\n");
}
