import { ExecutionResult, joinLines, splitLinesPreserveEmpty } from "../../types";
import { isPlainObject, mapEachLinePreserveEol, previewText } from "./shared";

export type UrlEncodingType = "url" | "urlFull" | "urlPathAndQuery" | "formUrlEncoded";

export interface UrlEncodingOptions {
  preserveEncoded?: boolean;
}

const VALID_PERCENT_SEQ_RE = /^%[0-9a-fA-F]{2}/;

function encodePreservingPercent(text: string, encoder: (segment: string) => string, malformed: string[]): string {
  let out = "";
  let buffer = "";
  const flush = (): void => {
    if (buffer.length > 0) {
      out += encoder(buffer);
      buffer = "";
    }
  };

  for (let i = 0; i < text.length;) {
    if (text[i] === "%") {
      const slice = text.slice(i, i + 3);
      if (VALID_PERCENT_SEQ_RE.test(slice)) {
        flush();
        out += slice;
        i += 3;
        continue;
      }
      // Record malformed % sequence (up to 3 chars for readability)
      malformed.push(slice);
      flush();
      out += "%25";
      i += 1;
      continue;
    }
    buffer += text[i];
    i += 1;
  }
  flush();
  return out;
}

function encodeFormComponent(value: string): string {
  return new URLSearchParams([["", value]]).toString().slice(1);
}

function decodeFormComponent(value: string): string {
  try {
    return decodeURIComponent(value.replace(/\+/g, " "));
  } catch {
    throw new Error(`Invalid URL-encoded text: "${previewText(value)}"`);
  }
}

function appendFormEntry(params: URLSearchParams, key: string, value: unknown): void {
  if (Array.isArray(value)) {
    for (const item of value) {
      if (item === null || item === undefined) {
        params.append(key, "");
      } else if (typeof item === "object") {
        params.append(key, JSON.stringify(item));
      } else {
        params.append(key, String(item));
      }
    }
    return;
  }
  if (value === null || value === undefined) {
    params.append(key, "");
  } else if (typeof value === "object") {
    params.append(key, JSON.stringify(value));
  } else {
    params.append(key, String(value));
  }
}

function encodeFormUrlEncoded(text: string, preserveEncoded = false, malformed: string[] = []): string {
  if (text === "") {
    return "";
  }
  const encodeValue = (v: string): string =>
    preserveEncoded ? encodePreservingPercent(v, encodeFormComponent, malformed) : encodeFormComponent(v);

  const trimmed = text.trim();
  if (trimmed.startsWith("{")) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      parsed = undefined;
    }
    if (isPlainObject(parsed)) {
      if (!preserveEncoded) {
        const params = new URLSearchParams();
        for (const [key, value] of Object.entries(parsed)) {
          appendFormEntry(params, key, value);
        }
        return params.toString();
      }
      const pairs: string[] = [];
      for (const [key, value] of Object.entries(parsed)) {
        const items = Array.isArray(value) ? value : [value];
        for (const item of items) {
          const valStr =
            item === null || item === undefined ? "" : typeof item === "object" ? JSON.stringify(item) : String(item);
          pairs.push(`${encodeValue(key)}=${encodeValue(valStr)}`);
        }
      }
      return pairs.join("&");
    }
  }

  const lines = splitLinesPreserveEmpty(text);
  const nonEmptyLines = lines.filter((line) => line !== "");
  const allKeyValueLines = nonEmptyLines.length > 0 && nonEmptyLines.every((line) => line.indexOf("=") > 0);
  if (allKeyValueLines) {
    if (!preserveEncoded) {
      const params = new URLSearchParams();
      for (const line of nonEmptyLines) {
        const eqIndex = line.indexOf("=");
        params.append(line.slice(0, eqIndex), line.slice(eqIndex + 1));
      }
      return params.toString();
    }
    return nonEmptyLines
      .map((line) => {
        const eqIndex = line.indexOf("=");
        return `${encodeValue(line.slice(0, eqIndex))}=${encodeValue(line.slice(eqIndex + 1))}`;
      })
      .join("&");
  }

  return encodeValue(text);
}

function decodeFormUrlEncoded(text: string): string {
  if (text === "") {
    return "";
  }
  if (text.includes("=") && !/\s/.test(text)) {
    const segments = text.split("&").filter((seg) => seg !== "");
    if (segments.length > 0 && segments.every((seg) => seg.indexOf("=") > 0)) {
      const decodedPairs = segments.map((seg) => {
        const eqIndex = seg.indexOf("=");
        const key = decodeFormComponent(seg.slice(0, eqIndex));
        const val = decodeFormComponent(seg.slice(eqIndex + 1));
        return `${key}=${val}`;
      });
      return joinLines(decodedPairs);
    }
  }
  return decodeFormComponent(text);
}

function encodeComponentSafe(value: string): string {
  return encodeURIComponent(value);
}

function decodeComponentSafe(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    throw new Error(`Invalid URL-encoded text: "${previewText(value)}"`);
  }
}

function transformUrlPathAndQuery(
  text: string,
  direction: "encode" | "decode",
  preserveEncoded = false,
  malformed: string[] = [],
): string {
  if (text === "") {
    return "";
  }
  const fn =
    direction === "encode"
      ? preserveEncoded
        ? (v: string) => encodePreservingPercent(v, encodeComponentSafe, malformed)
        : encodeComponentSafe
      : decodeComponentSafe;

  const hashIndex = text.indexOf("#");
  const beforeHash = hashIndex >= 0 ? text.slice(0, hashIndex) : text;
  const hashPart = hashIndex >= 0 ? `#${fn(text.slice(hashIndex + 1))}` : "";

  const queryIndex = beforeHash.indexOf("?");
  const beforeQuery = queryIndex >= 0 ? beforeHash.slice(0, queryIndex) : beforeHash;
  let queryPart = "";
  if (queryIndex >= 0) {
    const rawQuery = beforeHash.slice(queryIndex + 1);
    const transformedQuery = rawQuery
      .split("&")
      .map((pair) => {
        if (pair === "") {
          return "";
        }
        const eqIndex = pair.indexOf("=");
        if (eqIndex < 0) {
          return fn(pair);
        }
        const key = fn(pair.slice(0, eqIndex));
        const val = fn(pair.slice(eqIndex + 1));
        return `${key}=${val}`;
      })
      .join("&");
    queryPart = `?${transformedQuery}`;
  }

  const originMatch = /^([a-zA-Z][a-zA-Z0-9+.-]*:\/\/[^/]*)(.*)$/.exec(beforeQuery);
  const origin = originMatch ? originMatch[1] : "";
  const rawPath = originMatch ? originMatch[2] : beforeQuery;
  const transformedPath = rawPath.split("/").map(fn).join("/");

  return `${origin}${transformedPath}${queryPart}${hashPart}`;
}

function encodeUrlSingle(
  text: string,
  type: UrlEncodingType,
  preserveEncoded = false,
  malformed: string[] = [],
): string {
  switch (type) {
    case "url":
      return preserveEncoded ? encodePreservingPercent(text, encodeURIComponent, malformed) : encodeURIComponent(text);
    case "urlFull":
      return preserveEncoded ? encodePreservingPercent(text, encodeURI, malformed) : encodeURI(text);
    case "urlPathAndQuery":
      return transformUrlPathAndQuery(text, "encode", preserveEncoded, malformed);
    case "formUrlEncoded":
      return encodeFormUrlEncoded(text, preserveEncoded, malformed);
  }
}

function decodeUrlSingle(text: string, type: UrlEncodingType): string {
  switch (type) {
    case "url":
      try {
        return decodeURIComponent(text);
      } catch {
        throw new Error(`Invalid URL-encoded text: "${previewText(text)}"`);
      }
    case "urlFull":
      try {
        return decodeURI(text);
      } catch {
        throw new Error(`Invalid URI-encoded text: "${previewText(text)}"`);
      }
    case "urlPathAndQuery":
      return transformUrlPathAndQuery(text, "decode");
    case "formUrlEncoded":
      return decodeFormUrlEncoded(text);
  }
}

export function transformUrlEncoding(
  input: string,
  type: UrlEncodingType,
  direction: "encode" | "decode",
  onEachLine: boolean,
  options: UrlEncodingOptions = {},
): string {
  return transformUrlEncodingWithReport(input, type, direction, onEachLine, options).output;
}

export function transformUrlEncodingWithReport(
  input: string,
  type: UrlEncodingType,
  direction: "encode" | "decode",
  onEachLine: boolean,
  options: UrlEncodingOptions = {},
): ExecutionResult {
  const preserveEncoded = direction === "encode" && Boolean(options.preserveEncoded);
  const malformed: string[] = [];
  const fn =
    direction === "encode"
      ? (line: string) => encodeUrlSingle(line, type, preserveEncoded, malformed)
      : (line: string) => decodeUrlSingle(line, type);
  const output = onEachLine ? mapEachLinePreserveEol(input, fn) : fn(input);

  if (malformed.length > 0) {
    const sample = malformed
      .slice(0, 5)
      .map((s) => JSON.stringify(s))
      .join(", ");
    const suffix = malformed.length > 5 ? ` (+${malformed.length - 5} more)` : "";
    const detail = `Found ${malformed.length} malformed percent sequence${malformed.length === 1 ? "" : "s"} (encoded as %25): ${sample}${suffix}`;
    return { output, warning: detail, report: detail };
  }
  return { output };
}
