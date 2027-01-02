const IPV4_OCTET = "(?:25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)";
const IPV4_CORE = `${IPV4_OCTET}(?:\\.${IPV4_OCTET}){3}`;
const HEX_GROUP = "[0-9a-fA-F]{1,4}";
const IPV6_CORE = [
  `(?:${HEX_GROUP}:){6}${IPV4_CORE}`,
  `(?:${HEX_GROUP}:){1,4}:${IPV4_CORE}`,
  `::(?:[fF]{4}(?::0{1,4})?:)?${IPV4_CORE}`,
  `(?:${HEX_GROUP}:){7}${HEX_GROUP}`,
  `(?:${HEX_GROUP}:){1,6}:${HEX_GROUP}`,
  `(?:${HEX_GROUP}:){1,5}(?::${HEX_GROUP}){1,2}`,
  `(?:${HEX_GROUP}:){1,4}(?::${HEX_GROUP}){1,3}`,
  `(?:${HEX_GROUP}:){1,3}(?::${HEX_GROUP}){1,4}`,
  `(?:${HEX_GROUP}:){1,2}(?::${HEX_GROUP}){1,5}`,
  `${HEX_GROUP}:(?::${HEX_GROUP}){1,6}`,
  `(?:${HEX_GROUP}:){1,7}:`,
  `:(?::${HEX_GROUP}){1,7}`,
].join("|");

export const EMAIL_REGEX_SOURCE =
  "(?<![a-zA-Z0-9._%+-])[a-zA-Z0-9][a-zA-Z0-9._%+-]*@[a-zA-Z0-9](?:[a-zA-Z0-9-]*[a-zA-Z0-9])?(?:\\.[a-zA-Z0-9](?:[a-zA-Z0-9-]*[a-zA-Z0-9])?)*\\.[a-zA-Z]{2,}\\b";

export const URL_REGEX_SOURCE = "(?:https?|ftp):\\/\\/[^\\s<>\"'`{}\\[\\]]+";

export const IP_REGEX_SOURCE = `(?:(?<![a-zA-Z0-9:])(?:${IPV6_CORE})(?![a-zA-Z0-9:])|(?<!\\d\\.|\\d)(?:${IPV4_CORE})(?!\\.\\d|\\d))`;

export function trimTrailingUrlPunctuation(url: string): string {
  let end = url.length;
  while (end > 0) {
    const ch = url[end - 1];
    if (".,;:!?'".includes(ch)) {
      end--;
      continue;
    }
    if (ch === ")") {
      const slice = url.slice(0, end);
      const opens = (slice.match(/\(/g) || []).length;
      const closes = (slice.match(/\)/g) || []).length;
      if (closes > opens) {
        end--;
        continue;
      }
    }
    break;
  }
  return url.slice(0, end);
}
