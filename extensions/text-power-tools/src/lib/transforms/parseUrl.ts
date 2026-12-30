import { ExecutionResult, joinLines, splitLinesPreserveEmpty } from "../types";

export type ParseUrlMode = "toJson" | "queryToJson" | "jsonToUrl" | "stripTracking" | "keepParams";

const TRACKING_PARAM_EXACT = /* @__PURE__ */ new Set([
  "fbclid",
  "gclid",
  "gclsrc",
  "dclid",
  "msclkid",
  "yclid",
  "mc_cid",
  "mc_eid",
  "ref",
  "ref_src",
  "ref_url",
  "igshid",
  "si",
  "spm",
  "_hsenc",
  "_hsmi",
  "mkt_tok",
  "vero_id",
  "wickedid",
  "twclid",
]);

function isTrackingParam(name: string): boolean {
  const lower = name.toLowerCase();
  return lower.startsWith("utm_") || TRACKING_PARAM_EXACT.has(lower);
}

function searchParamsToObject(params: URLSearchParams): Record<string, string | string[]> {
  const obj: Record<string, string | string[]> = {};
  for (const [key, value] of params.entries()) {
    if (key === "__proto__" || key === "constructor" || key === "prototype") {
      continue;
    }
    const existing = obj[key];
    if (existing === undefined) {
      obj[key] = value;
    } else if (Array.isArray(existing)) {
      existing.push(value);
    } else {
      obj[key] = [existing, value];
    }
  }
  return obj;
}

function appendObjectToSearchParams(params: URLSearchParams, obj: Record<string, unknown>): void {
  for (const [key, value] of Object.entries(obj)) {
    if (value === undefined || value === null) {
      continue;
    }
    if (Array.isArray(value)) {
      for (const item of value) {
        if (item !== undefined && item !== null) {
          params.append(key, String(item));
        }
      }
    } else if (typeof value === "object") {
      params.append(key, JSON.stringify(value));
    } else {
      params.append(key, String(value));
    }
  }
}

function parseUrlFlexible(raw: string): { url: URL; inferredScheme: boolean } {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new Error("Input URL is empty.");
  }
  try {
    return { url: new URL(trimmed), inferredScheme: false };
  } catch {
    if (/^[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+(?:[:/?#]|$)/.test(trimmed)) {
      return { url: new URL(`https://${trimmed}`), inferredScheme: true };
    }
    throw new Error(`Invalid URL: "${trimmed}"`);
  }
}

function urlToJson(input: string): ExecutionResult {
  const { url, inferredScheme } = parseUrlFlexible(input);
  const pathSegments = url.pathname
    .split("/")
    .filter(Boolean)
    .map((seg) => {
      try {
        return decodeURIComponent(seg);
      } catch {
        return seg;
      }
    });

  const breakdown = {
    protocol: url.protocol,
    username: url.username,
    password: url.password,
    host: url.host,
    hostname: url.hostname,
    port: url.port,
    pathname: url.pathname,
    pathSegments,
    query: searchParamsToObject(url.searchParams),
    hash: url.hash,
  };

  return {
    output: JSON.stringify(breakdown, null, 2),
    message: inferredScheme ? "Parsed URL (inferred https://)" : "Parsed URL",
  };
}

function queryToJson(input: string): ExecutionResult {
  const trimmed = input.trim();
  if (!trimmed) {
    return { output: "{}", message: "Empty query string" };
  }

  let params: URLSearchParams;
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed)) {
    const url = new URL(trimmed);
    params = url.searchParams;
  } else {
    const qIndex = trimmed.indexOf("?");
    const rawQuery = qIndex >= 0 ? trimmed.slice(qIndex + 1) : trimmed;
    const hashIndex = rawQuery.indexOf("#");
    const cleanQuery = hashIndex >= 0 ? rawQuery.slice(0, hashIndex) : rawQuery;
    params = new URLSearchParams(cleanQuery);
  }

  const obj = searchParamsToObject(params);
  const count = Object.keys(obj).length;
  return {
    output: JSON.stringify(obj, null, 2),
    message: `Parsed ${count} query parameter${count === 1 ? "" : "s"}`,
  };
}

function jsonToUrl(input: string): ExecutionResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(input);
  } catch (err) {
    throw new Error(`Invalid JSON: ${err instanceof Error ? err.message : String(err)}`);
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Input JSON must be an object.");
  }

  const obj = parsed as Record<string, unknown>;
  const hasUrlShape =
    typeof obj.host === "string" || typeof obj.hostname === "string" || typeof obj.protocol === "string";

  if (hasUrlShape) {
    const protocolRaw = typeof obj.protocol === "string" && obj.protocol.trim() ? obj.protocol.trim() : "https:";
    const protocol = protocolRaw.endsWith(":") ? protocolRaw : `${protocolRaw}:`;
    const hostOrName =
      typeof obj.hostname === "string" && obj.hostname.trim()
        ? obj.hostname.trim()
        : typeof obj.host === "string" && obj.host.trim()
          ? obj.host.trim()
          : "";
    if (!hostOrName) {
      throw new Error("URL JSON must include a non-empty host or hostname.");
    }

    const url = new URL(`${protocol}//${hostOrName}`);
    if (typeof obj.port === "string" || typeof obj.port === "number") {
      url.port = String(obj.port);
    }
    if (typeof obj.username === "string") {
      url.username = obj.username;
    }
    if (typeof obj.password === "string") {
      url.password = obj.password;
    }
    if (typeof obj.pathname === "string") {
      url.pathname = obj.pathname;
    } else if (Array.isArray(obj.pathSegments)) {
      url.pathname = `/${obj.pathSegments.map((s) => encodeURIComponent(String(s))).join("/")}`;
    }

    if (obj.query && typeof obj.query === "object" && !Array.isArray(obj.query)) {
      appendObjectToSearchParams(url.searchParams, obj.query as Record<string, unknown>);
    }

    if (typeof obj.hash === "string" && obj.hash) {
      url.hash = obj.hash.startsWith("#") ? obj.hash : `#${obj.hash}`;
    }

    return { output: url.toString(), message: "Rebuilt URL" };
  }

  const params = new URLSearchParams();
  appendObjectToSearchParams(params, obj);
  return { output: params.toString(), message: "Built query string" };
}

function stripTrackingFromText(input: string): ExecutionResult {
  if (!input.trim()) {
    return { output: input, message: "Empty input" };
  }

  let removedTotal = 0;
  let unparsed = 0;

  const lines = splitLinesPreserveEmpty(input).map((line) => {
    if (!line.trim()) {
      return line;
    }
    const leading = line.match(/^\s*/)?.[0] ?? "";
    const trailing = line.match(/\s*$/)?.[0] ?? "";
    const trimmed = line.trim();

    let url: URL;
    let inferredScheme = false;
    try {
      const parsed = parseUrlFlexible(trimmed);
      url = parsed.url;
      inferredScheme = parsed.inferredScheme;
    } catch {
      unparsed += 1;
      return line;
    }

    const keysToRemove: string[] = [];
    for (const key of url.searchParams.keys()) {
      if (isTrackingParam(key)) {
        keysToRemove.push(key);
      }
    }
    for (const key of keysToRemove) {
      url.searchParams.delete(key);
    }
    removedTotal += keysToRemove.length;

    const rebuilt = inferredScheme ? url.toString().replace(/^https:\/\//i, "") : url.toString();
    return `${leading}${rebuilt}${trailing}`;
  });

  const warning =
    unparsed > 0 ? `${unparsed} line${unparsed === 1 ? "" : "s"} could not be parsed as a URL` : undefined;
  return {
    output: joinLines(lines),
    message: `Removed ${removedTotal} tracking parameter${removedTotal === 1 ? "" : "s"}`,
    warning,
  };
}

function parseAllowedParams(raw?: string): Set<string> {
  const allowSet = new Set<string>();
  if (!raw) {
    return allowSet;
  }
  for (const part of raw.split(",")) {
    const trimmed = part.trim();
    if (trimmed) {
      allowSet.add(trimmed);
    }
  }
  return allowSet;
}

function splitQueryOnly(trimmed: string): { prefix: string; query: string; suffix: string } | null {
  if (trimmed.startsWith("?")) {
    const hashIndex = trimmed.indexOf("#", 1);
    return {
      prefix: "?",
      query: hashIndex >= 0 ? trimmed.slice(1, hashIndex) : trimmed.slice(1),
      suffix: hashIndex >= 0 ? trimmed.slice(hashIndex) : "",
    };
  }
  if (/^[^/?#\s]+=[^&#\s]*(?:&[^?#\s]+=[^&#\s]*)*$/.test(trimmed)) {
    return { prefix: "", query: trimmed, suffix: "" };
  }
  return null;
}

function keepParamsFromText(input: string, allowedParams?: string): ExecutionResult {
  if (!input.trim()) {
    return { output: input, message: "Empty input" };
  }

  const allowSet = parseAllowedParams(allowedParams);
  let keptTotal = 0;
  let removedTotal = 0;
  let unparsed = 0;

  const lines = splitLinesPreserveEmpty(input).map((line) => {
    if (!line.trim()) {
      return line;
    }
    const leading = line.match(/^\s*/)?.[0] ?? "";
    const trailing = line.match(/\s*$/)?.[0] ?? "";
    const trimmed = line.trim();

    const queryOnly = splitQueryOnly(trimmed);
    if (queryOnly) {
      const sourceParams = new URLSearchParams(queryOnly.query);
      const filtered = new URLSearchParams();
      for (const [key, value] of sourceParams.entries()) {
        if (allowSet.has(key)) {
          filtered.append(key, value);
          keptTotal += 1;
        } else {
          removedTotal += 1;
        }
      }
      return `${leading}${queryOnly.prefix}${filtered.toString()}${queryOnly.suffix}${trailing}`;
    }

    let url: URL;
    let inferredScheme = false;
    try {
      const parsed = parseUrlFlexible(trimmed);
      url = parsed.url;
      inferredScheme = parsed.inferredScheme;
    } catch {
      unparsed += 1;
      return line;
    }

    const filtered = new URLSearchParams();
    for (const [key, value] of url.searchParams.entries()) {
      if (allowSet.has(key)) {
        filtered.append(key, value);
        keptTotal += 1;
      } else {
        removedTotal += 1;
      }
    }
    url.search = filtered.toString();

    const rebuilt = inferredScheme ? url.toString().replace(/^https:\/\//i, "") : url.toString();
    return `${leading}${rebuilt}${trailing}`;
  });

  const warning =
    unparsed > 0 ? `${unparsed} line${unparsed === 1 ? "" : "s"} could not be parsed as a URL` : undefined;
  return {
    output: joinLines(lines),
    message: `Kept ${keptTotal} parameter${keptTotal === 1 ? "" : "s"} (removed ${removedTotal})`,
    warning,
  };
}

export function parseAndTransformUrl(input: string, mode: ParseUrlMode, allowedParams?: string): ExecutionResult {
  switch (mode) {
    case "queryToJson":
      return queryToJson(input);
    case "jsonToUrl":
      return jsonToUrl(input);
    case "stripTracking":
      return stripTrackingFromText(input);
    case "keepParams":
      return keepParamsFromText(input, allowedParams);
    case "toJson":
    default:
      return urlToJson(input);
  }
}
