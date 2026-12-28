/**
 * Client-side defense-in-depth passkey, credential, and tracker URL redactor.
 * Mirrors PurePTCore's SensitiveTextRedactor behavior without mutual recursion.
 */

const COMPOUND_SENSITIVE_STEMS = [
  "passkey",
  "torrent_pass",
  "authkey",
  "rsskey",
  "dlkey",
  "passhash",
  "downhash",
  "session_id",
  "session-id",
  "sessionid",
  "sessid",
  "api_key",
  "apikey",
  "password",
  "passwd",
  "secret",
  "token",
  "auth",
];

const DELIMITED_SENSITIVE_KEYS = new Set([
  "key",
  "pid",
  "pk",
  "pwd",
  "sid",
  "sig",
  "sign",
  "signature",
  "session",
  "pass",
]);

const EXPLICIT_SECRET_PATH_LABELS = new Set([
  "passkey",
  "torrent_pass",
  "pid",
  "auth",
  "authkey",
  "rsskey",
  "dlkey",
  "passhash",
  "downhash",
  "sid",
  "session_id",
  "session-id",
  "sessionid",
  "sessid",
  "session",
  "token",
  "key",
  "apikey",
  "api_key",
  "pk",
  "secret",
  "password",
  "passwd",
  "pwd",
  "sig",
  "sign",
  "signature",
]);

const DOWNLOAD_PATH_LABELS = new Set(["download", "dl", "rss", "feed"]);

const BENIGN_ROUTING_WORDS = new Set([
  "tracker",
  "bt",
  "bittorrent",
  "torrent",
  "torrents",
  "api",
  "rpc",
  "public",
  "private",
  "ssl",
  "tls",
  "ipv4",
  "ipv6",
  "http",
  "https",
  "udp",
  "ws",
  "wss",
  "php",
  "cgi-bin",
  "transmission",
  "redacted",
]);

const SCRIPT_EXTENSIONS = [
  ".php",
  ".cgi",
  ".py",
  ".pl",
  ".aspx",
  ".asp",
  ".jsp",
  ".html",
  ".htm",
  ".torrent",
];

const BENIGN_SECRET_STATUS_WORDS = new Set([
  "invalid",
  "unknown",
  "missing",
  "expired",
  "disabled",
  "enabled",
  "required",
  "failed",
  "error",
  "denied",
  "rejected",
  "blocked",
  "banned",
  "unregistered",
  "unauthorized",
  "forbidden",
  "not",
  "none",
  "null",
  "nil",
  "empty",
  "true",
  "false",
  "ok",
  "valid",
  "redacted",
  "please",
  "check",
  "reset",
  "mismatch",
  "bearer",
  "basic",
]);

const URL_MATCH_RE =
  /\b(?:https?|wss?|udp|ftp|purept):\/\/[^\s'"<>]+|\bmagnet:\?[^\s'"<>]+/gi;
const SCHEMELESS_USERINFO_URL_RE =
  /(?:^|(?<=[\s([{"']))(?!mailto:)[^\s/@:'"<>]+:[^\s/@'"<>]+@[^\s'"<>]+/gi;
const SCHEMELESS_HOST_PATTERN =
  "(?:(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\\.)+[A-Za-z]{2,63}" +
  "|(?:\\d{1,3}\\.){3}\\d{1,3}|localhost|\\[[0-9a-fA-F:]+\\])";
const SCHEMELESS_HOST_URL_RE = new RegExp(
  `(?<![A-Za-z0-9._~:/@-])${SCHEMELESS_HOST_PATTERN}(?::\\d{1,5})?/[^\\s'"<>]+`,
  "g",
);
const SCHEMELESS_PATH_RE = /(?<![A-Za-z0-9._~:/-])\/(?:[^\s'"<>?#)]+)/g;
const ENCODED_KEY_VALUE_RE =
  /(%3F|%26)([a-z0-9_-]+(?:\.[a-z0-9_-]+)*)%3D((?:(?!%26|%23)[^\s&;"'#])+)/gi;
const AUTH_HEADER_RE =
  /(\bauthorization\s*:\s*(?:(?:bearer|basic|token)\s+)?)([^\s,;"']+)/gi;
const BEARER_TOKEN_RE = /(\b(?:bearer|basic)\s+)([A-Za-z0-9._~+/=-]{8,})/gi;
const JSON_KEY_VALUE_RE =
  /(["'])([a-z0-9_-]+(?:\.[a-z0-9_-]+)*)\1(\s*:\s*)(?:(["'])((?:\\.|(?!\4)[^\\])*)\4|([A-Za-z0-9._~+/=-]+))/gi;
const COLON_KEY_VALUE_RE =
  /(?:^|(?<=[\s([{"',;]))([a-zA-Z0-9_-]+(?:\.[a-zA-Z0-9_-]+)*)(\s*:\s*)(?:(['"])((?:\\.|(?!\3)[^\\])+)\3|([^\s"',);\]{}#]+))/g;
const SPACE_KEY_VALUE_RE =
  /(?:^|(?<=[\s([{"',;]))([a-zA-Z0-9_-]+(?:\.[a-zA-Z0-9_-]+)*)([ \t]+)(?:(['"])((?:\\.|(?!\3)[^\\])+)\3|([^\s"',);\]{}#:=]+))/g;
const KEY_VALUE_RE =
  /((?:^|[?&\s,(;[{:'"])(?:(?:set-)?cookie\s*=\s*)?([a-z0-9_-]+(?:\.[a-z0-9_-]+)*)\s*=\s*)(?:(['"])((?:\\.|(?!\3)[^\\])*)\3|([^&\s"',);\]{}#]+))/gi;

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HEX16_RE = /^[0-9a-f]{16,}$/i;
const VERSION_SEGMENT_RE = /^v\d+$/;
const MAGNET_URL_PARAM_RE = /^(?:tr|ws|as|xs|mt)(?:\.\d+)?$/;
const SIMPLE_TRAILING_PUNCTUATION = new Set([".", ",", ";", ":", "!", "?"]);
const MAX_NESTED_URL_DEPTH = 8;
const REDACTED = "REDACTED";

/**
 * Decodes percent-encoded URI components without throwing on malformed byte sequences.
 * @param {string} value
 * @returns {string}
 */
function decodeURIComponentSafe(value) {
  return String(value ?? "").replace(/(?:%[0-9a-fA-F]{2})+/g, (sequence) => {
    try {
      return decodeURIComponent(sequence);
    } catch {
      return sequence.replace(/%[0-9a-fA-F]{2}/g, (singleByte) => {
        try {
          return decodeURIComponent(singleByte);
        } catch {
          return singleByte;
        }
      });
    }
  });
}

/**
 * Returns true if a parameter or key name looks like a credential or secret.
 * @param {string} rawKey
 * @returns {boolean}
 */
function isSensitiveParamName(rawKey) {
  const lower = String(rawKey ?? "")
    .trim()
    .toLowerCase();
  if (!lower) {
    return false;
  }
  if (COMPOUND_SENSITIVE_STEMS.some((stem) => lower.includes(stem))) {
    return true;
  }
  const parts = lower.split(/[_.-]+/);
  return parts.some((part) => DELIMITED_SENSITIVE_KEYS.has(part));
}

/**
 * Checks whether a lowercased segment represents an announce or scrape endpoint.
 * @param {string} lowerSegment
 * @returns {boolean}
 */
function isEndpointSegment(lowerSegment) {
  return (
    lowerSegment === "announce" ||
    lowerSegment === "scrape" ||
    lowerSegment.startsWith("announce.") ||
    lowerSegment.startsWith("scrape.")
  );
}

/**
 * Checks whether a lowercased segment is `tracker.php`.
 * @param {string} lowerSegment
 * @returns {boolean}
 */
function isTrackerPHPSegment(lowerSegment) {
  return lowerSegment === "tracker.php";
}

/**
 * Checks whether a lowercased segment is a benign routing word.
 * @param {string} lowerSegment
 * @returns {boolean}
 */
function isBenignRoutingSegment(lowerSegment) {
  if (
    BENIGN_ROUTING_WORDS.has(lowerSegment) ||
    VERSION_SEGMENT_RE.test(lowerSegment)
  ) {
    return true;
  }
  if (lowerSegment.includes("-") && !UUID_RE.test(lowerSegment)) {
    const parts = lowerSegment.split("-");
    if (
      parts.length > 0 &&
      parts.every(
        (part) =>
          part.length > 0 &&
          (BENIGN_ROUTING_WORDS.has(part) ||
            isEndpointSegment(part) ||
            VERSION_SEGMENT_RE.test(part)),
      )
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Checks whether a lowercased segment ends with a known script or `.torrent` extension.
 * @param {string} lowerSegment
 * @returns {boolean}
 */
function hasScriptExtension(lowerSegment) {
  return SCRIPT_EXTENSIONS.some((ext) => lowerSegment.endsWith(ext));
}

/**
 * Checks whether a path segment looks like a high-entropy token or UUID.
 * @param {string} segment
 * @returns {boolean}
 */
function isHighEntropyToken(segment) {
  if (UUID_RE.test(segment) || HEX16_RE.test(segment)) {
    return true;
  }
  if (segment.length < 16 || segment.includes(".")) {
    return false;
  }
  if (!/^[A-Za-z0-9_-]+$/.test(segment)) {
    return false;
  }
  return /[A-Za-z]/.test(segment) && /\d/.test(segment);
}

/**
 * Checks whether a space-delimited value is likely an actual secret token rather than prose.
 * @param {string} value
 * @returns {boolean}
 */
function isLikelySpaceDelimitedSecretToken(value) {
  const lower = value.toLowerCase();
  if (!value || lower === "redacted" || BENIGN_SECRET_STATUS_WORDS.has(lower)) {
    return false;
  }
  if (isHighEntropyToken(value)) {
    return true;
  }
  if (!/^[A-Za-z0-9_+\-/=.]+$/.test(value)) {
    return false;
  }
  if (/^\d{4,}$/.test(value)) {
    return true;
  }
  const hasDigit = /\d/.test(value);
  if (value.length >= 6 && hasDigit) {
    return true;
  }
  const hasUpper = /[A-Z]/.test(value);
  const hasLower = /[a-z]/.test(value);
  const hasTokenPunct = /[_+\-/=.]/.test(value);
  return value.length >= 12 && ((hasUpper && hasLower) || hasTokenPunct);
}

/**
 * Redacts passkey-like segments inside a URL path.
 * @param {string} path
 * @param {boolean} isKnownTrackerURL
 * @returns {string}
 */
function redactPath(path, isKnownTrackerURL) {
  if (!path || !path.includes("/")) {
    return path;
  }

  const rawComponents = path.split("/");
  /** @type {number[]} */
  const nonEmptyIndices = [];
  for (let i = 0; i < rawComponents.length; i++) {
    if (rawComponents[i] !== "") {
      nonEmptyIndices.push(i);
    }
  }
  if (nonEmptyIndices.length === 0) {
    return path;
  }

  const segments = nonEmptyIndices.map((idx) => rawComponents[idx]);
  const shouldRedact = new Array(segments.length).fill(false);

  for (let index = 0; index < segments.length; index++) {
    const segment = segments[index];
    const lower = segment.toLowerCase();

    // Rule 1: Segment immediately following an explicit secret label (e.g., /passkey/<token>).
    if (index > 0) {
      const prevLower = segments[index - 1].toLowerCase();
      if (
        EXPLICIT_SECRET_PATH_LABELS.has(prevLower) &&
        !isEndpointSegment(lower)
      ) {
        shouldRedact[index] = true;
        continue;
      }
    }

    // Skip redacting endpoints, benign routing words, and script/.torrent filenames.
    if (
      isEndpointSegment(lower) ||
      isTrackerPHPSegment(lower) ||
      isBenignRoutingSegment(lower) ||
      hasScriptExtension(lower)
    ) {
      continue;
    }

    // Rule 2: Any non-benign segment after /announce/, /scrape/, or /tracker.php/.
    let hasPrecedingEndpoint = false;
    for (let j = 0; j < index; j++) {
      const prev = segments[j].toLowerCase();
      if (isEndpointSegment(prev) || isTrackerPHPSegment(prev)) {
        hasPrecedingEndpoint = true;
        break;
      }
    }
    if (hasPrecedingEndpoint) {
      shouldRedact[index] = true;
      continue;
    }

    // Rule 3: Segment immediately before /announce or /scrape (Gazelle, MAM, etc.).
    if (
      index + 1 < segments.length &&
      isEndpointSegment(segments[index + 1].toLowerCase())
    ) {
      if (segment.length >= 8 || /\d/.test(segment)) {
        shouldRedact[index] = true;
        continue;
      }
    }

    // Rule 4: High-entropy token preceding an endpoint, following a download/feed label, or in a known tracker URL.
    let hasFollowingEndpoint = false;
    for (let j = index + 1; j < segments.length; j++) {
      if (isEndpointSegment(segments[j].toLowerCase())) {
        hasFollowingEndpoint = true;
        break;
      }
    }
    let hasPrecedingDownloadLabel = false;
    for (let j = 0; j < index; j++) {
      if (DOWNLOAD_PATH_LABELS.has(segments[j].toLowerCase())) {
        hasPrecedingDownloadLabel = true;
        break;
      }
    }
    if (
      (hasFollowingEndpoint ||
        hasPrecedingDownloadLabel ||
        isKnownTrackerURL) &&
      isHighEntropyToken(segment)
    ) {
      shouldRedact[index] = true;
    }
  }

  for (let segIdx = 0; segIdx < nonEmptyIndices.length; segIdx++) {
    if (shouldRedact[segIdx]) {
      rawComponents[nonEmptyIndices[segIdx]] = REDACTED;
    }
  }
  return rawComponents.join("/");
}

/**
 * Redacts userinfo from an authority string.
 * @param {string} authority
 * @returns {string}
 */
function redactUserinfoInAuthority(authority) {
  const atIndex = authority.lastIndexOf("@");
  if (atIndex === -1) {
    return authority;
  }
  const userinfo = authority.slice(0, atIndex);
  const hostPart = authority.slice(atIndex + 1);
  if (userinfo.includes(":")) {
    return `${REDACTED}:${REDACTED}@${hostPart}`;
  }
  return `${REDACTED}@${hostPart}`;
}

/**
 * Redacts authority and path segments for malformed or schemeless URLs.
 * @param {string} base
 * @param {boolean} isKnownTrackerURL
 * @returns {string}
 */
function redactBaseAuthorityAndPath(base, isKnownTrackerURL) {
  const schemeSep = base.indexOf("://");
  if (schemeSep !== -1) {
    const schemeEnd = schemeSep + 3;
    const schemePrefix = base.slice(0, schemeEnd);
    const remainder = base.slice(schemeEnd);
    const slashIndex = remainder.indexOf("/");
    const authority =
      slashIndex === -1 ? remainder : remainder.slice(0, slashIndex);
    const path = slashIndex === -1 ? "" : remainder.slice(slashIndex);
    const redactedAuthority = redactUserinfoInAuthority(authority);
    const redactedPath = path ? redactPath(path, isKnownTrackerURL) : "";
    return schemePrefix + redactedAuthority + redactedPath;
  }

  if (base.startsWith("/")) {
    return redactPath(base, isKnownTrackerURL);
  }

  const slashIndex = base.indexOf("/");
  const firstPart = slashIndex === -1 ? base : base.slice(0, slashIndex);
  const path = slashIndex === -1 ? "" : base.slice(slashIndex);
  const redactedFirst = redactUserinfoInAuthority(firstPart);
  const redactedPath = path ? redactPath(path, isKnownTrackerURL) : "";
  return redactedFirst + redactedPath;
}

/**
 * Returns true if a decoded nested magnet parameter is a benign non-URL URN.
 * @param {string} value
 * @returns {boolean}
 */
function isSafeUrn(value) {
  const lower = decodeURIComponentSafe(String(value ?? "")).toLowerCase();
  return (
    lower.startsWith("urn:") &&
    !lower.includes("://") &&
    !lower.includes("magnet:?") &&
    !lower.includes("@") &&
    !lower.includes("?") &&
    !lower.includes("=")
  );
}

/**
 * Redacts a nested target URL value with bounded recursion that fails closed.
 * @param {string} rawKey
 * @param {string} rawValue
 * @param {number} depth
 * @param {boolean} allowUrn
 * @returns {string}
 */
function redactNestedUrlValue(rawKey, rawValue, depth, allowUrn) {
  const decodedTarget = decodeURIComponentSafe(rawValue);
  if (depth >= MAX_NESTED_URL_DEPTH) {
    if (allowUrn && isSafeUrn(decodedTarget)) {
      return `${rawKey}=${rawValue}`;
    }
    return `${rawKey}=${REDACTED}`;
  }
  const redactedTarget = redactURL(decodedTarget, true, depth + 1);
  const wasPercentEncoded =
    rawValue.includes("%") && decodedTarget !== rawValue;
  if (wasPercentEncoded) {
    return `${rawKey}=${encodeURIComponent(redactedTarget)}`;
  }
  return `${rawKey}=${redactedTarget}`;
}

/**
 * Redacts sensitive query parameters and nested purept:// target URLs.
 * @param {string} query
 * @param {boolean} [isPurePTScheme]
 * @param {number} [depth]
 * @returns {string}
 */
function redactQueryString(query, isPurePTScheme = false, depth = 0) {
  return query
    .split("&")
    .map((pair) => {
      const eqIndex = pair.indexOf("=");
      if (eqIndex === -1) {
        return pair;
      }
      const rawKey = pair.slice(0, eqIndex);
      const rawValue = pair.slice(eqIndex + 1);
      const decodedKey = decodeURIComponentSafe(rawKey);
      if (isSensitiveParamName(decodedKey)) {
        return `${rawKey}=${REDACTED}`;
      }
      const lowerKey = decodedKey.toLowerCase();
      if (
        isPurePTScheme &&
        (lowerKey === "url" || lowerKey === "uri" || lowerKey === "magnet") &&
        rawValue
      ) {
        return redactNestedUrlValue(rawKey, rawValue, depth, false);
      }
      return pair;
    })
    .join("&");
}

/**
 * Redacts sensitive tokens in a URL fragment.
 * @param {string} fragment
 * @param {boolean} isKnownTrackerURL
 * @param {boolean} [isPurePTScheme]
 * @param {number} [depth]
 * @returns {string}
 */
function redactFragment(
  fragment,
  isKnownTrackerURL,
  isPurePTScheme = false,
  depth = 0,
) {
  const qIndex = fragment.indexOf("?");
  if (qIndex !== -1) {
    const prefix = fragment.slice(0, qIndex);
    const query = fragment.slice(qIndex + 1);
    const redactedPrefix = prefix.includes("/")
      ? redactPath(prefix, isKnownTrackerURL)
      : prefix;
    return `${redactedPrefix}?${redactQueryString(query, isPurePTScheme, depth)}`;
  }
  if (fragment.includes("=")) {
    return redactQueryString(fragment, isPurePTScheme, depth);
  }
  if (fragment.includes("/")) {
    return redactPath(fragment, isKnownTrackerURL);
  }
  return fragment;
}

/**
 * Splits a raw URL string into base, query, and fragment parts.
 * @param {string} rawUrl
 * @returns {{ base: string, queryPart: string | null, fragmentPart: string | null }}
 */
function splitBaseQueryAndFragment(rawUrl) {
  const firstQuery = rawUrl.indexOf("?");
  const firstFragment = rawUrl.indexOf("#");

  if (firstQuery !== -1 && firstFragment !== -1) {
    if (firstQuery < firstFragment) {
      return {
        base: rawUrl.slice(0, firstQuery),
        queryPart: rawUrl.slice(firstQuery + 1, firstFragment),
        fragmentPart: rawUrl.slice(firstFragment + 1),
      };
    }
    return {
      base: rawUrl.slice(0, firstFragment),
      queryPart: null,
      fragmentPart: rawUrl.slice(firstFragment + 1),
    };
  }
  if (firstQuery !== -1) {
    return {
      base: rawUrl.slice(0, firstQuery),
      queryPart: rawUrl.slice(firstQuery + 1),
      fragmentPart: null,
    };
  }
  if (firstFragment !== -1) {
    return {
      base: rawUrl.slice(0, firstFragment),
      queryPart: null,
      fragmentPart: rawUrl.slice(firstFragment + 1),
    };
  }
  return {
    base: rawUrl,
    queryPart: null,
    fragmentPart: null,
  };
}

/**
 * Redacts malformed or schemeless URL strings.
 * @param {string} rawUrl
 * @param {boolean} isKnownTrackerURL
 * @param {number} [depth]
 * @returns {string}
 */
function redactMalformedOrSchemelessURL(rawUrl, isKnownTrackerURL, depth = 0) {
  const { base, queryPart, fragmentPart } = splitBaseQueryAndFragment(rawUrl);
  const isPurePTScheme = base.toLowerCase().startsWith("purept://");
  let output = redactBaseAuthorityAndPath(base, isKnownTrackerURL);
  if (queryPart !== null) {
    output += `?${redactQueryString(queryPart, isPurePTScheme, depth)}`;
  }
  if (fragmentPart !== null) {
    output += `#${redactFragment(fragmentPart, isKnownTrackerURL, isPurePTScheme, depth)}`;
  }
  return output;
}

/**
 * Redacts embedded tracker URLs and secret parameters inside a magnet URI.
 * @param {string} rawUri
 * @param {number} [depth]
 * @returns {string}
 */
function redactMagnetURI(rawUri, depth = 0) {
  const prefixLength = "magnet:?".length;
  const prefix = rawUri.slice(0, prefixLength);
  const rest = rawUri.slice(prefixLength);
  const hashIndex = rest.indexOf("#");
  const queryPart = hashIndex === -1 ? rest : rest.slice(0, hashIndex);
  const fragmentPart = hashIndex === -1 ? null : rest.slice(hashIndex + 1);

  const pairs = queryPart.split("&").map((rawSegment) => {
    const eqIndex = rawSegment.indexOf("=");
    if (eqIndex === -1) {
      return rawSegment;
    }
    const name = rawSegment.slice(0, eqIndex);
    const value = rawSegment.slice(eqIndex + 1);
    const decodedName = decodeURIComponentSafe(name);
    if (isSensitiveParamName(decodedName)) {
      return `${name}=${REDACTED}`;
    }
    const lowerName = decodedName.toLowerCase();
    if (MAGNET_URL_PARAM_RE.test(lowerName)) {
      return redactNestedUrlValue(name, value, depth, true);
    }
    return rawSegment;
  });

  let output = prefix + pairs.join("&");
  if (fragmentPart !== null) {
    output += `#${redactFragment(fragmentPart, true, false, depth)}`;
  }
  return output;
}

/**
 * Redacts sensitive credentials, path tokens, and nested targets from a URL.
 * @param {string} rawUrl
 * @param {boolean} isKnownTrackerURL
 * @param {number} [depth]
 * @returns {string}
 */
function redactURL(rawUrl, isKnownTrackerURL, depth = 0) {
  const input = String(rawUrl ?? "");
  const trimmed = input.trim();
  if (!trimmed) {
    return input;
  }
  // Trailing whitespace can hide a final path passkey from the token checks.
  const url = isKnownTrackerURL ? trimmed : input;

  if (url.toLowerCase().startsWith("magnet:?")) {
    return redactMagnetURI(url, depth);
  }

  if (
    !url.includes("://") &&
    !url.includes("/") &&
    !url.includes("?") &&
    /%(?:2f|3a|3d|3f|26|40)/i.test(url)
  ) {
    const decoded = decodeURIComponentSafe(url);
    if (decoded !== url) {
      if (depth >= MAX_NESTED_URL_DEPTH) {
        return REDACTED;
      }
      return encodeURIComponent(
        redactURL(decoded, isKnownTrackerURL, depth + 1),
      );
    }
  }

  if (url.includes("://")) {
    try {
      const parsed = new URL(url);
      if (parsed.host || parsed.hostname) {
        if (parsed.password) {
          parsed.username = REDACTED;
          parsed.password = REDACTED;
        } else if (parsed.username) {
          parsed.username = REDACTED;
        }

        if (parsed.pathname) {
          parsed.pathname = redactPath(parsed.pathname, isKnownTrackerURL);
        }

        const isPurePTScheme = parsed.protocol.toLowerCase() === "purept:";
        if (parsed.search && parsed.search.length > 1) {
          const redactedQuery = redactQueryString(
            parsed.search.slice(1),
            isPurePTScheme,
            depth,
          );
          parsed.search = redactedQuery ? `?${redactedQuery}` : "";
        }

        if (parsed.hash && parsed.hash.length > 1) {
          const redactedFrag = redactFragment(
            parsed.hash.slice(1),
            isKnownTrackerURL,
            isPurePTScheme,
            depth,
          );
          parsed.hash = redactedFrag ? `#${redactedFrag}` : "";
        }

        return parsed.toString();
      }
    } catch {
      return redactMalformedOrSchemelessURL(url, isKnownTrackerURL, depth);
    }
  }

  return redactMalformedOrSchemelessURL(url, isKnownTrackerURL, depth);
}

/**
 * Separates unmatched trailing punctuation from a matched URL candidate.
 * @param {string} candidate
 * @returns {[string, string]}
 */
function splitTrailingPunctuation(candidate) {
  let core = candidate;
  let trailing = "";

  /**
   * Counts occurrences of `ch` in `str`.
   * @param {string} str
   * @param {string} ch
   * @returns {number}
   */
  const countChar = (str, ch) => {
    let count = 0;
    for (let i = 0; i < str.length; i++) {
      if (str[i] === ch) {
        count++;
      }
    }
    return count;
  };

  while (core.length > 0) {
    const last = core[core.length - 1];
    if (SIMPLE_TRAILING_PUNCTUATION.has(last)) {
      trailing = last + trailing;
      core = core.slice(0, -1);
      continue;
    }
    if (last === ")" && countChar(core, ")") > countChar(core, "(")) {
      trailing = last + trailing;
      core = core.slice(0, -1);
      continue;
    }
    if (last === "]" && countChar(core, "]") > countChar(core, "[")) {
      trailing = last + trailing;
      core = core.slice(0, -1);
      continue;
    }
    if (last === "}" && countChar(core, "}") > countChar(core, "{")) {
      trailing = last + trailing;
      core = core.slice(0, -1);
      continue;
    }
    break;
  }

  return [core, trailing];
}

/**
 * Redacts JSON key-value secret literals.
 * @param {string} text
 * @returns {string}
 */
function redactJSONKeyValuePairs(text) {
  return text.replace(
    JSON_KEY_VALUE_RE,
    (
      /** @type {string} */ full,
      /** @type {string} */ keyQuote,
      /** @type {string} */ key,
      /** @type {string} */ sep,
      /** @type {string | undefined} */ valQuote,
      /** @type {string | undefined} */ quotedVal,
      /** @type {string | undefined} */ unquotedVal,
    ) => {
      if (!isSensitiveParamName(key)) {
        return full;
      }
      if (valQuote !== undefined && quotedVal !== undefined) {
        if (!quotedVal || quotedVal.toLowerCase() === "redacted") {
          return full;
        }
        return `${keyQuote}${key}${keyQuote}${sep}${valQuote}${REDACTED}${valQuote}`;
      }
      if (unquotedVal !== undefined) {
        const lower = unquotedVal.toLowerCase();
        if (
          lower === "null" ||
          lower === "true" ||
          lower === "false" ||
          lower === "redacted"
        ) {
          return full;
        }
        return `${keyQuote}${key}${keyQuote}${sep}${REDACTED}`;
      }
      return full;
    },
  );
}

/**
 * Redacts colon-delimited key-value secrets.
 * @param {string} text
 * @returns {string}
 */
function redactColonKeyValuePairs(text) {
  /** @type {RegExpExecArray[]} */
  const matches = [];
  COLON_KEY_VALUE_RE.lastIndex = 0;
  while (COLON_KEY_VALUE_RE.lastIndex < text.length) {
    const match = COLON_KEY_VALUE_RE.exec(text);
    if (!match) {
      break;
    }
    const key = match[1];
    if (key && isSensitiveParamName(key)) {
      matches.push(match);
      COLON_KEY_VALUE_RE.lastIndex = Math.max(
        match.index + match[0].length,
        match.index + 1,
      );
    } else {
      COLON_KEY_VALUE_RE.lastIndex = Math.max(
        match.index + (key ? key.length : 1),
        match.index + 1,
      );
    }
  }
  if (matches.length === 0) {
    return text;
  }

  let output = text;
  for (let i = matches.length - 1; i >= 0; i--) {
    const match = matches[i];
    const key = match[1];
    const sep = match[2];
    const quote = match[3];
    const quotedVal = match[4];
    const unquotedVal = match[5];
    /** @type {string | null} */
    let replacement = null;

    if (quote !== undefined && quotedVal !== undefined) {
      if (quotedVal.toLowerCase() !== "redacted") {
        replacement = `${key}${sep}${quote}${REDACTED}${quote}`;
      }
    } else if (unquotedVal !== undefined) {
      const lower = unquotedVal.toLowerCase();
      if (lower !== "redacted" && !BENIGN_SECRET_STATUS_WORDS.has(lower)) {
        replacement = `${key}${sep}${REDACTED}`;
      }
    }

    if (replacement !== null) {
      output =
        output.slice(0, match.index) +
        replacement +
        output.slice(match.index + match[0].length);
    }
  }
  return output;
}

/**
 * Redacts space-delimited key-value secrets.
 * @param {string} text
 * @returns {string}
 */
function redactSpaceDelimitedSecrets(text) {
  /** @type {RegExpExecArray[]} */
  const matches = [];
  SPACE_KEY_VALUE_RE.lastIndex = 0;
  while (SPACE_KEY_VALUE_RE.lastIndex < text.length) {
    const match = SPACE_KEY_VALUE_RE.exec(text);
    if (!match) {
      break;
    }
    const key = match[1];
    if (key && isSensitiveParamName(key)) {
      matches.push(match);
      SPACE_KEY_VALUE_RE.lastIndex = Math.max(
        match.index + match[0].length,
        match.index + 1,
      );
    } else {
      SPACE_KEY_VALUE_RE.lastIndex = Math.max(
        match.index + (key ? key.length : 1),
        match.index + 1,
      );
    }
  }
  if (matches.length === 0) {
    return text;
  }

  let output = text;
  for (let i = matches.length - 1; i >= 0; i--) {
    const match = matches[i];
    const key = match[1];
    const sep = match[2];
    const quote = match[3];
    const quotedVal = match[4];
    const unquotedVal = match[5];
    /** @type {string | null} */
    let replacement = null;

    if (quote !== undefined && quotedVal !== undefined) {
      const lower = quotedVal.toLowerCase();
      if (
        quotedVal &&
        lower !== "redacted" &&
        !BENIGN_SECRET_STATUS_WORDS.has(lower)
      ) {
        replacement = `${key}${sep}${quote}${REDACTED}${quote}`;
      }
    } else if (unquotedVal !== undefined) {
      if (isLikelySpaceDelimitedSecretToken(unquotedVal)) {
        replacement = `${key}${sep}${REDACTED}`;
      }
    }

    if (replacement !== null) {
      output =
        output.slice(0, match.index) +
        replacement +
        output.slice(match.index + match[0].length);
    }
  }
  return output;
}

/**
 * Redacts `=`-delimited key-value secrets.
 * @param {string} text
 * @returns {string}
 */
function redactKeyValuePairs(text) {
  /** @type {RegExpExecArray[]} */
  const matches = [];
  KEY_VALUE_RE.lastIndex = 0;
  while (KEY_VALUE_RE.lastIndex < text.length) {
    const match = KEY_VALUE_RE.exec(text);
    if (!match) {
      break;
    }
    const prefix = match[1];
    const key = match[2];
    if (key && isSensitiveParamName(key)) {
      matches.push(match);
      KEY_VALUE_RE.lastIndex = Math.max(
        match.index + match[0].length,
        match.index + 1,
      );
    } else {
      KEY_VALUE_RE.lastIndex = Math.max(
        match.index + (prefix ? prefix.length : 1),
        match.index + 1,
      );
    }
  }
  if (matches.length === 0) {
    return text;
  }

  let output = text;
  for (let i = matches.length - 1; i >= 0; i--) {
    const match = matches[i];
    const prefix = match[1];
    const quote = match[3];
    const quotedVal = match[4];
    const unquotedVal = match[5];
    /** @type {string | null} */
    let replacement = null;

    if (quote !== undefined && quotedVal !== undefined) {
      if (quotedVal && quotedVal.toLowerCase() !== "redacted") {
        replacement = `${prefix}${quote}${REDACTED}${quote}`;
      }
    } else if (unquotedVal !== undefined) {
      if (unquotedVal.toLowerCase() !== "redacted") {
        replacement = `${prefix}${REDACTED}`;
      }
    }

    if (replacement !== null) {
      output =
        output.slice(0, match.index) +
        replacement +
        output.slice(match.index + match[0].length);
    }
  }
  return output;
}

/**
 * Redacts userinfo, passkeys, and secret path/query segments from a URL string.
 * @param {string} rawUrl
 * @returns {string}
 */
export function redactTrackerURL(rawUrl) {
  const input = String(rawUrl ?? "");
  if (!input) {
    return "";
  }
  return redactURL(input, true, 0);
}

/**
 * Redacts embedded tracker URLs, Authorization headers, and key=value secrets in free text.
 * @param {string} rawText
 * @returns {string}
 */
export function redactSensitiveText(rawText) {
  let text = String(rawText ?? "");
  if (!text) {
    return "";
  }

  text = text.replace(URL_MATCH_RE, (candidate) => {
    const [core, trailing] = splitTrailingPunctuation(candidate);
    return redactURL(core, false, 0) + trailing;
  });
  text = text.replace(SCHEMELESS_USERINFO_URL_RE, (candidate) => {
    const [core, trailing] = splitTrailingPunctuation(candidate);
    return redactURL(core, false, 0) + trailing;
  });
  text = text.replace(SCHEMELESS_HOST_URL_RE, (candidate) => {
    const [core, trailing] = splitTrailingPunctuation(candidate);
    return redactURL(core, false, 0) + trailing;
  });
  text = text.replace(SCHEMELESS_PATH_RE, (candidate) => {
    const [core, trailing] = splitTrailingPunctuation(candidate);
    return redactPath(core, false) + trailing;
  });
  text = text.replace(
    ENCODED_KEY_VALUE_RE,
    (
      /** @type {string} */ full,
      /** @type {string} */ sep,
      /** @type {string} */ key,
      /** @type {string} */ value,
    ) => {
      if (!isSensitiveParamName(key) || value.toLowerCase() === "redacted") {
        return full;
      }
      return `${sep}${key}%3D${REDACTED}`;
    },
  );
  text = text.replace(AUTH_HEADER_RE, `$1${REDACTED}`);
  text = text.replace(BEARER_TOKEN_RE, `$1${REDACTED}`);
  text = redactJSONKeyValuePairs(text);
  text = redactColonKeyValuePairs(text);
  text = redactSpaceDelimitedSecrets(text);
  text = redactKeyValuePairs(text);

  return text;
}
