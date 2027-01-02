import { randomInt } from "node:crypto";
import { countGraphemes } from "../../text";
import { EMAIL_REGEX_SOURCE, IP_REGEX_SOURCE, URL_REGEX_SOURCE, trimTrailingUrlPunctuation } from "../extractShared";

const ALPHANUMERIC_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";

export type RedactObfuscateMode =
  "redactAll" | "redactFields" | "redactEmail" | "redactIp" | "redactUrl" | "obfuscateWords" | "obfuscateChars";

function parseFieldNames(raw?: string): Set<string> {
  if (!raw) {
    return new Set();
  }
  const fields = new Set<string>();
  for (const part of raw.split(/[,\s]+/)) {
    const trimmed = part.trim().toLowerCase();
    if (trimmed) {
      fields.add(trimmed);
    }
  }
  return fields;
}

function skipJsonWhitespace(text: string, pos: number): number {
  while (pos < text.length && (text[pos] === " " || text[pos] === "\t" || text[pos] === "\r" || text[pos] === "\n")) {
    pos += 1;
  }
  return pos;
}

function scanJsonStringEnd(text: string, start: number): number {
  let i = start + 1;
  while (i < text.length) {
    const ch = text[i];
    if (ch === "\\") {
      i += 2;
      continue;
    }
    if (ch === '"') {
      return i + 1;
    }
    i += 1;
  }
  return -1;
}

function scanJsonValueEnd(text: string, start: number): number {
  const pos = skipJsonWhitespace(text, start);
  if (pos >= text.length) {
    return -1;
  }
  const ch = text[pos];
  if (ch === '"') {
    return scanJsonStringEnd(text, pos);
  }
  if (ch === "{" || ch === "[") {
    const close = ch === "{" ? "}" : "]";
    let depth = 1;
    let i = pos + 1;
    while (i < text.length && depth > 0) {
      const c = text[i];
      if (c === '"') {
        const strEnd = scanJsonStringEnd(text, i);
        if (strEnd === -1) return -1;
        i = strEnd;
        continue;
      }
      if (c === ch) depth += 1;
      else if (c === close) depth -= 1;
      i += 1;
    }
    return depth === 0 ? i : -1;
  }
  let i = pos;
  while (i < text.length && !/[\s,}\]]/.test(text[i])) {
    i += 1;
  }
  return i > pos ? i : -1;
}

function redactJsonSpan(
  text: string,
  start: number,
  end: number,
  fields: ReadonlySet<string>,
  replaceValue: (rawValue: string) => string,
): Array<{ start: number; end: number; text: string }> {
  const replacements: Array<{ start: number; end: number; text: string }> = [];
  let pos = skipJsonWhitespace(text, start);
  if (pos >= end) {
    return replacements;
  }
  const ch = text[pos];
  if (ch === "{") {
    pos = skipJsonWhitespace(text, pos + 1);
    while (pos < end && text[pos] !== "}") {
      if (text[pos] !== '"') break;
      const keyEnd = scanJsonStringEnd(text, pos);
      if (keyEnd === -1) break;
      const rawKey = text.slice(pos, keyEnd);
      let decodedKey: string;
      try {
        decodedKey = JSON.parse(rawKey);
      } catch {
        break;
      }
      pos = skipJsonWhitespace(text, keyEnd);
      if (text[pos] !== ":") break;
      const valStart = skipJsonWhitespace(text, pos + 1);
      const valEnd = scanJsonValueEnd(text, valStart);
      if (valEnd === -1) break;
      if (fields.has(decodedKey.toLowerCase())) {
        const rawVal = text.slice(valStart, valEnd);
        const token = replaceValue(rawVal);
        replacements.push({ start: valStart, end: valEnd, text: JSON.stringify(token) });
      } else if (text[valStart] === "{" || text[valStart] === "[") {
        replacements.push(...redactJsonSpan(text, valStart, valEnd, fields, replaceValue));
      }
      pos = skipJsonWhitespace(text, valEnd);
      if (text[pos] === ",") {
        pos = skipJsonWhitespace(text, pos + 1);
      } else {
        break;
      }
    }
  } else if (ch === "[") {
    pos = skipJsonWhitespace(text, pos + 1);
    while (pos < end && text[pos] !== "]") {
      const valStart = pos;
      const valEnd = scanJsonValueEnd(text, valStart);
      if (valEnd === -1) break;
      if (text[valStart] === "{" || text[valStart] === "[") {
        replacements.push(...redactJsonSpan(text, valStart, valEnd, fields, replaceValue));
      }
      pos = skipJsonWhitespace(text, valEnd);
      if (text[pos] === ",") {
        pos = skipJsonWhitespace(text, pos + 1);
      } else {
        break;
      }
    }
  }
  return replacements;
}

function redactStructuredJson(
  input: string,
  fields: ReadonlySet<string>,
  replaceValue: (rawValue: string) => string,
): string | null {
  const trimmed = input.trim();
  if (!trimmed.startsWith("{") && !trimmed.startsWith("[")) {
    return null;
  }
  try {
    JSON.parse(trimmed);
  } catch {
    return null;
  }
  const edits = redactJsonSpan(input, 0, input.length, fields, replaceValue).sort((a, b) => b.start - a.start);
  let out = input;
  for (const edit of edits) {
    out = `${out.slice(0, edit.start)}${edit.text}${out.slice(edit.end)}`;
  }
  return out;
}

function redactNamedFields(input: string, rawFieldNames: string, replacement: string, consistent: boolean): string {
  const fields = parseFieldNames(rawFieldNames);
  if (fields.size === 0) {
    return input;
  }

  const labelMap = consistent ? new Map<string, string>() : undefined;
  const replaceValue = (rawValue: string): string => {
    if (!labelMap) {
      return replacement;
    }
    const existing = labelMap.get(rawValue);
    if (existing !== undefined) {
      return existing;
    }
    const label = `[FIELD_${labelMap.size + 1}]`;
    labelMap.set(rawValue, label);
    return label;
  };

  const jsonResult = redactStructuredJson(input, fields, replaceValue);
  if (jsonResult !== null) {
    return jsonResult;
  }

  // YAML / KV line-oriented pass preserving indentation, quotes, comments, and structure
  const lines = input.split(/(\r?\n)/);
  let pendingBlockIndent: number | null = null;

  for (let i = 0; i < lines.length; i += 2) {
    const line = lines[i];

    if (pendingBlockIndent !== null) {
      if (line.trim() === "") {
        continue;
      }
      const indentMatch = /^(\s*)/.exec(line);
      const indentLen = indentMatch ? indentMatch[1].length : 0;
      if (indentLen > pendingBlockIndent) {
        const listMatch = /^(\s*(?:-\s+)?)(.*?)(\s+#.*)?$/.exec(line);
        if (listMatch) {
          const val = listMatch[2];
          if (val !== "") {
            lines[i] = `${listMatch[1]}${replaceValue(val)}${listMatch[3] ?? ""}`;
          }
        }
        continue;
      }
      pendingBlockIndent = null;
    }

    // YAML / single-pair colon line: "key: value"
    const colonMatch = /^(\s*(?:-\s+)?)(["']?)([\p{L}\p{N}_.-]+)\2(\s*:\s*)(.*)$/u.exec(line);
    if (colonMatch) {
      const [, prefix, quote, key, sep, rest] = colonMatch;
      if (fields.has(key.toLowerCase())) {
        const trimmedRest = rest.trim();
        if (trimmedRest === "" || /^[|>][+-]?\d*$/.test(trimmedRest)) {
          pendingBlockIndent = prefix.length;
          continue;
        }
        const quotedDouble = /^"([^"\\]*(?:\\.[^"\\]*)*)"(\s+#.*)?$/.exec(rest);
        if (quotedDouble) {
          lines[i] = `${prefix}${quote}${key}${quote}${sep}"${replaceValue(quotedDouble[1])}"${quotedDouble[2] ?? ""}`;
          continue;
        }
        const quotedSingle = /^'([^'\\]*(?:\\.[^'\\]*)*)'(\s+#.*)?$/.exec(rest);
        if (quotedSingle) {
          lines[i] = `${prefix}${quote}${key}${quote}${sep}'${replaceValue(quotedSingle[1])}'${quotedSingle[2] ?? ""}`;
          continue;
        }
        const unquoted = /^(.*?)(\s+#.*)?$/.exec(rest);
        if (unquoted && unquoted[1].trim() !== "") {
          lines[i] = `${prefix}${quote}${key}${quote}${sep}${replaceValue(unquoted[1].trim())}${unquoted[2] ?? ""}`;
          continue;
        }
      }
      continue;
    }

    // Inline KV pairs separated by whitespace, semicolons, or commas: "user=alice token=secret"
    lines[i] = line.replace(
      /(^|[\s;,])(["']?)([\p{L}\p{N}_.-]+)\2(\s*=\s*)("[^"\\]*(?:\\.[^"\\]*)*"|'[^'\\]*(?:\\.[^'\\]*)*'|[^\s;,]+)/gu,
      (full, lead: string, quote: string, key: string, eq: string, value: string) => {
        if (!fields.has(key.toLowerCase())) {
          return full;
        }
        if (value.startsWith('"') && value.endsWith('"')) {
          return `${lead}${quote}${key}${quote}${eq}"${replaceValue(value.slice(1, -1))}"`;
        }
        if (value.startsWith("'") && value.endsWith("'")) {
          return `${lead}${quote}${key}${quote}${eq}'${replaceValue(value.slice(1, -1))}'`;
        }
        return `${lead}${quote}${key}${quote}${eq}${replaceValue(value)}`;
      },
    );
  }

  return lines.join("");
}

function randomAlphanumeric(length: number): string {
  let result = "";
  for (let i = 0; i < length; i++) {
    result += ALPHANUMERIC_CHARS[randomInt(0, ALPHANUMERIC_CHARS.length)];
  }
  return result;
}

export function redactObfuscate(
  input: string,
  mode: RedactObfuscateMode,
  replacement = "[REDACTED]",
  consistent = false,
  redactFieldNames = "",
): string {
  const createLabeler = (prefix: "EMAIL" | "IP" | "URL", caseInsensitive: boolean) => {
    const map = new Map<string, string>();
    return (value: string): string => {
      const key = caseInsensitive ? value.toLowerCase() : value;
      const existing = map.get(key);
      if (existing) {
        return existing;
      }
      const label = `[${prefix}_${map.size + 1}]`;
      map.set(key, label);
      return label;
    };
  };

  switch (mode) {
    case "redactFields":
      return redactNamedFields(input, redactFieldNames, replacement, consistent);
    case "redactUrl": {
      const labelUrl = consistent ? createLabeler("URL", false) : undefined;
      return input.replace(new RegExp(URL_REGEX_SOURCE, "gi"), (raw) => {
        const clean = trimTrailingUrlPunctuation(raw);
        const token = labelUrl ? labelUrl(clean) : replacement;
        return `${token}${raw.slice(clean.length)}`;
      });
    }
    case "redactEmail": {
      const labelEmail = consistent ? createLabeler("EMAIL", true) : undefined;
      return input.replace(new RegExp(EMAIL_REGEX_SOURCE, "g"), (match) =>
        labelEmail ? labelEmail(match) : replacement,
      );
    }
    case "redactIp": {
      const labelIp = consistent ? createLabeler("IP", true) : undefined;
      return input.replace(new RegExp(IP_REGEX_SOURCE, "g"), (match) => (labelIp ? labelIp(match) : replacement));
    }
    case "redactAll": {
      const afterFields = redactFieldNames.trim()
        ? redactNamedFields(input, redactFieldNames, replacement, consistent)
        : input;
      const labelUrl = consistent ? createLabeler("URL", false) : undefined;
      const labelEmail = consistent ? createLabeler("EMAIL", true) : undefined;
      const labelIp = consistent ? createLabeler("IP", true) : undefined;
      const combined = new RegExp(`(${URL_REGEX_SOURCE})|(${EMAIL_REGEX_SOURCE})|(${IP_REGEX_SOURCE})`, "gi");
      return afterFields.replace(combined, (full, urlMatch?: string, emailMatch?: string) => {
        if (urlMatch !== undefined) {
          const clean = trimTrailingUrlPunctuation(urlMatch);
          const token = labelUrl ? labelUrl(clean) : replacement;
          return `${token}${urlMatch.slice(clean.length)}`;
        }
        if (emailMatch !== undefined) {
          return labelEmail ? labelEmail(emailMatch) : replacement;
        }
        return labelIp ? labelIp(full) : replacement;
      });
    }
    case "obfuscateWords": {
      const cache = consistent ? new Map<string, string>() : undefined;
      return input.replace(/[\p{L}\p{N}]+/gu, (word) => {
        if (cache) {
          const existing = cache.get(word);
          if (existing !== undefined) {
            return existing;
          }
          const obf = randomAlphanumeric(countGraphemes(word));
          cache.set(word, obf);
          return obf;
        }
        return randomAlphanumeric(countGraphemes(word));
      });
    }
    case "obfuscateChars": {
      const cache = consistent ? new Map<string, string>() : undefined;
      return input.replace(/\S+/gu, (chunk) => {
        if (cache) {
          const existing = cache.get(chunk);
          if (existing !== undefined) {
            return existing;
          }
          const obf = randomAlphanumeric(countGraphemes(chunk));
          cache.set(chunk, obf);
          return obf;
        }
        return randomAlphanumeric(countGraphemes(chunk));
      });
    }
  }
}
