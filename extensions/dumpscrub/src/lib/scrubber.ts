export type ScrubMode = "pseudonymize" | "mask";

export type EntityType =
  | "db_uri_password"
  | "jwt"
  | "bearer_token"
  | "api_key"
  | "email"
  | "credit_card"
  | "ssn"
  | "ipv6"
  | "ipv4"
  | "phone";

export interface ScrubSample {
  type: EntityType;
  preview: string;
  replacement: string;
}

export interface ScrubResult {
  scrubbedText: string;
  totalReplacements: number;
  countsByType: Record<EntityType, number>;
  samples: ScrubSample[];
  mode: ScrubMode;
}

export const ENTITY_LABELS: Record<EntityType, string> = {
  db_uri_password: "DB passwords",
  jwt: "JWTs",
  bearer_token: "Bearer tokens",
  api_key: "API keys",
  email: "emails",
  credit_card: "credit cards",
  ssn: "SSNs",
  ipv6: "IPv6 addresses",
  ipv4: "IPv4 addresses",
  phone: "phone numbers",
};

const ALL_ENTITY_TYPES: EntityType[] = [
  "db_uri_password",
  "jwt",
  "bearer_token",
  "api_key",
  "email",
  "credit_card",
  "ssn",
  "ipv6",
  "ipv4",
  "phone",
];

function fnv1a32(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function deterministicHex(input: string, length: number): string {
  const h1 = fnv1a32(input).toString(16).padStart(8, "0");
  const h2 = fnv1a32(`ds:${input}:salt`).toString(16).padStart(8, "0");
  return (h1 + h2).slice(0, length);
}

function deterministicDigits(input: string, length: number): string {
  const h1 = String(fnv1a32(input)).padStart(10, "0");
  const h2 = String(fnv1a32(`num:${input}`)).padStart(10, "0");
  return (h1 + h2).slice(0, length);
}

export function isValidLuhn(raw: string): boolean {
  const digits = raw.replace(/\D/g, "");
  if (digits.length < 13 || digits.length > 19) return false;
  if (/^(\d)\1+$/.test(digits)) return false;

  let sum = 0;
  let shouldDouble = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let digit = digits.charCodeAt(i) - 48;
    if (shouldDouble) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
    shouldDouble = !shouldDouble;
  }
  return sum % 10 === 0;
}

function computeLuhnCheckDigit(prefix15: string): string {
  let sum = 0;
  let shouldDouble = true;
  for (let i = prefix15.length - 1; i >= 0; i--) {
    let digit = prefix15.charCodeAt(i) - 48;
    if (shouldDouble) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
    shouldDouble = !shouldDouble;
  }
  return String((10 - (sum % 10)) % 10);
}

function safeSamplePreview(raw: string, type: EntityType): string {
  if (type === "email") {
    const atIdx = raw.indexOf("@");
    if (atIdx > 0) {
      const local = raw.slice(0, atIdx);
      const domain = raw.slice(atIdx + 1);
      const localHead = local.slice(0, Math.min(2, local.length));
      const domainParts = domain.split(".");
      const tld =
        domainParts.length > 1 ? `.${domainParts[domainParts.length - 1]}` : "";
      return `${localHead}***@***${tld}`;
    }
  }
  if (raw.length <= 6) {
    return `${raw.slice(0, 1)}***`;
  }
  if (raw.length <= 12) {
    return `${raw.slice(0, 2)}***${raw.slice(-2)}`;
  }
  return `${raw.slice(0, 4)}***${raw.slice(-2)}`;
}

function buildPseudonym(
  type: EntityType,
  rawValue: string,
  saltSuffix = "",
): string {
  const keyed = saltSuffix ? `${rawValue}#${saltSuffix}` : rawValue;
  switch (type) {
    case "db_uri_password":
      return `pw_redacted_${deterministicHex(keyed, 6)}`;
    case "jwt": {
      const h1 = deterministicHex(keyed, 4);
      const h2 = deterministicHex(`sig:${keyed}`, 6);
      return `eyJhbGciOiJub25lIn0.eyJzdWIiOiJ1c2VyXz${h1}In0.redacted_${h2}`;
    }
    case "bearer_token":
      return `tok_redacted_${deterministicHex(keyed, 8)}`;
    case "api_key":
      return `key_redacted_${deterministicHex(keyed, 8)}`;
    case "email":
      return `user_${deterministicHex(keyed.toLowerCase(), 12)}@redacted.invalid`;
    case "credit_card": {
      const suffix3 = deterministicDigits(keyed, 3);
      const body15 = `400000000000${suffix3}`;
      const full16 = body15 + computeLuhnCheckDigit(body15);
      if (rawValue.includes("-")) {
        return `${full16.slice(0, 4)}-${full16.slice(4, 8)}-${full16.slice(8, 12)}-${full16.slice(12, 16)}`;
      }
      if (rawValue.includes(" ")) {
        return `${full16.slice(0, 4)} ${full16.slice(4, 8)} ${full16.slice(8, 12)} ${full16.slice(12, 16)}`;
      }
      return full16;
    }
    case "ssn":
      return `900-00-${deterministicDigits(keyed, 4)}`;
    case "ipv6": {
      const h1 = deterministicHex(keyed.toLowerCase(), 4);
      const h2 = deterministicHex(`v6:${keyed.toLowerCase()}`, 4);
      return `2001:db8::${h1}:${h2}`;
    }
    case "ipv4": {
      const h = fnv1a32(keyed);
      const secondOctet = 64 + ((h >>> 16) & 0x3f); // RFC 6598 100.64.0.0/10 (4.19M addresses)
      const thirdOctet = (h >>> 8) & 0xff;
      const fourthOctet = (h % 253) + 1;
      return `100.${secondOctet}.${thirdOctet}.${fourthOctet}`;
    }
    case "phone":
      return `+1-555-010-${deterministicDigits(keyed, 4)}`;
  }
}

function buildMask(type: EntityType): string {
  switch (type) {
    case "db_uri_password":
      return "[REDACTED_DB_PASSWORD]";
    case "jwt":
      return "[REDACTED_JWT]";
    case "bearer_token":
      return "[REDACTED_BEARER_TOKEN]";
    case "api_key":
      return "[REDACTED_API_KEY]";
    case "email":
      return "[REDACTED_EMAIL]";
    case "credit_card":
      return "[REDACTED_CREDIT_CARD]";
    case "ssn":
      return "[REDACTED_SSN]";
    case "ipv6":
      return "[REDACTED_IPV6]";
    case "ipv4":
      return "[REDACTED_IPV4]";
    case "phone":
      return "[REDACTED_PHONE]";
  }
}

function isLikelyIpv6(candidate: string): boolean {
  if (!candidate.includes(":")) return false;
  const colons = (candidate.match(/:/g) ?? []).length;
  if (colons < 2) return false;
  // Reject plain timestamps like 12:34:56
  if (/^\d{1,2}:\d{2}:\d{2}$/.test(candidate)) return false;
  // Reject double-colon appearing more than once
  if (candidate.indexOf("::") !== candidate.lastIndexOf("::")) return false;

  const hasDoubleColon = candidate.includes("::");
  const parts = candidate.split(":").filter((p) => p.length > 0);
  if (!hasDoubleColon && parts.length !== 8) return false;
  if (hasDoubleColon && parts.length > 7) return false;
  return parts.every((p) => /^[0-9a-fA-F]{1,4}$/.test(p));
}

const DB_URI_RE =
  /\b((?:postgres|postgresql|mysql|mariadb|mongodb|mongodb\+srv|redis|rediss|amqp|amqps):\/\/[^:\s/@"'`,}\];<>]*:)([^@\s/"'`,}\];<>]+)(@)/gi;
const JWT_RE =
  /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g;
const BEARER_RE = /\b(Bearer[ \t]+)([A-Za-z0-9._~+/-]{16,}=*)/gi;
const API_KEY_RE =
  /\b(?:sk-ant-[A-Za-z0-9_-]{16,}|sk-proj-[A-Za-z0-9_-]{16,}|sk-[A-Za-z0-9_-]{20,}|(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}|xox[baprs]-[A-Za-z0-9-]{10,})\b/g;
const EMAIL_RE = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;
const CREDIT_CARD_CANDIDATE_RE =
  /(?<![A-Za-z0-9-])\d+(?:[ -]\d+)*(?![A-Za-z0-9-])/g;
const SSN_RE = /\b(?!000|666|9\d\d)\d{3}-(?!00)\d{2}-(?!0000)\d{4}\b/g;
const IPV6_CANDIDATE_RE =
  /(?<![A-Za-z0-9:])(?:[0-9a-fA-F]{0,4}:){2,7}[0-9a-fA-F]{0,4}(?![A-Za-z0-9:])/g;
const IPV4_RE =
  /(?<![A-Za-z0-9.])(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(?![A-Za-z0-9]|\.[A-Za-z0-9])/g;
const PHONE_RE =
  /(?<![A-Za-z0-9+])(?:\+[1-9]\d{0,2}[\s.-]?(?:\(\d{1,4}\)|\d{1,4})[\s.-]?\d{2,4}[\s.-]?\d{3,4}(?:[\s.-]?\d{1,4})?|\(\d{3}\)[\s.-]?\d{3}[\s.-]?\d{4}|[2-9]\d{2}[-.]\d{3}[-.]\d{4})(?![A-Za-z0-9])/g;

export function scrubText(
  input: string,
  mode: ScrubMode = "pseudonymize",
): ScrubResult {
  const countsByType = Object.fromEntries(
    ALL_ENTITY_TYPES.map((t) => [t, 0]),
  ) as Record<EntityType, number>;
  const samples: ScrubSample[] = [];
  const sampleSeen = new Set<string>();
  const replacements: string[] = [];
  const pseudonymCache = new Map<string, string>();
  const usedPseudonyms = new Map<EntityType, Set<string>>();
  let totalReplacements = 0;

  const getCollisionFreePseudonym = (
    type: EntityType,
    rawValue: string,
  ): string => {
    const normalizedKey =
      type === "email" || type === "ipv6"
        ? `${type}:${rawValue.toLowerCase()}`
        : `${type}:${rawValue}`;
    const existing = pseudonymCache.get(normalizedKey);
    if (existing !== undefined) {
      return existing;
    }

    let used = usedPseudonyms.get(type);
    if (!used) {
      used = new Set<string>();
      usedPseudonyms.set(type, used);
    }

    let candidate = buildPseudonym(type, rawValue);
    let attempt = 1;
    while (used.has(candidate) && attempt < 1000) {
      candidate = buildPseudonym(type, rawValue, String(attempt));
      attempt++;
    }
    used.add(candidate);
    pseudonymCache.set(normalizedKey, candidate);
    return candidate;
  };

  const registerReplacement = (type: EntityType, rawValue: string): string => {
    const replacement =
      mode === "mask"
        ? buildMask(type)
        : getCollisionFreePseudonym(type, rawValue);
    countsByType[type]++;
    totalReplacements++;

    const sampleKey = `${type}:${rawValue}`;
    if (samples.length < 20 && !sampleSeen.has(sampleKey)) {
      sampleSeen.add(sampleKey);
      samples.push({
        type,
        preview: safeSamplePreview(rawValue, type),
        replacement,
      });
    }

    const tokenIndex = replacements.length;
    replacements.push(replacement);
    return `\uE000DS_${tokenIndex}\uE001`;
  };

  let working = input;

  // 1. Database connection URI passwords (preserve scheme, user, host, path)
  working = working.replace(
    DB_URI_RE,
    (_full, prefix: string, password: string, atSign: string) => {
      return `${prefix}${registerReplacement("db_uri_password", password)}${atSign}`;
    },
  );

  // 2. JWTs
  working = working.replace(JWT_RE, (match) =>
    registerReplacement("jwt", match),
  );

  // 3. Bearer tokens (preserve "Bearer " prefix)
  working = working.replace(
    BEARER_RE,
    (_full, prefix: string, token: string) => {
      return `${prefix}${registerReplacement("bearer_token", token)}`;
    },
  );

  // 4. API keys
  working = working.replace(API_KEY_RE, (match) =>
    registerReplacement("api_key", match),
  );

  // 5. Emails
  working = working.replace(EMAIL_RE, (match) =>
    registerReplacement("email", match),
  );

  // 6. Luhn-validated credit card numbers
  working = working.replace(CREDIT_CARD_CANDIDATE_RE, (match) => {
    const digitsOnly = match.replace(/\D/g, "");
    if (digitsOnly.length < 13) {
      return match;
    }
    if (digitsOnly.length <= 19 && isValidLuhn(match)) {
      return registerReplacement("credit_card", match);
    }
    // Space-delimited log lines can place a numeric field right after a card number
    // (e.g. "4111 1111 1111 1111 123"). Scan space-delimited sub-slices for Luhn-valid cards.
    if (!match.includes(" ")) {
      return match;
    }
    const tokens = match.split(" ");
    const out: string[] = [];
    let i = 0;
    while (i < tokens.length) {
      let bestEnd = -1;
      for (let end = tokens.length; end > i; end--) {
        const slice = tokens.slice(i, end).join(" ");
        const sliceDigits = slice.replace(/\D/g, "").length;
        if (sliceDigits < 13) break;
        if (sliceDigits <= 19 && isValidLuhn(slice)) {
          bestEnd = end;
          break;
        }
      }
      if (bestEnd !== -1) {
        const cardSlice = tokens.slice(i, bestEnd).join(" ");
        out.push(registerReplacement("credit_card", cardSlice));
        i = bestEnd;
      } else {
        out.push(tokens[i]);
        i++;
      }
    }
    return out.join(" ");
  });

  // 7. US SSNs
  working = working.replace(SSN_RE, (match) =>
    registerReplacement("ssn", match),
  );

  // 8. IPv6
  working = working.replace(IPV6_CANDIDATE_RE, (match) => {
    if (!isLikelyIpv6(match)) return match;
    return registerReplacement("ipv6", match);
  });

  // 9. IPv4
  working = working.replace(IPV4_RE, (match) =>
    registerReplacement("ipv4", match),
  );

  // 10. Phone numbers (must have 7..15 digits)
  working = working.replace(PHONE_RE, (match) => {
    const digits = match.replace(/\D/g, "");
    if (digits.length < 7 || digits.length > 15) return match;
    return registerReplacement("phone", match);
  });

  // Expand sentinels back to final replacements
  const scrubbedText = working.replace(
    /\uE000DS_(\d+)\uE001/g,
    (_m, idxStr: string) => {
      return replacements[Number(idxStr)] ?? "";
    },
  );

  return {
    scrubbedText,
    totalReplacements,
    countsByType,
    samples,
    mode,
  };
}

export function formatHudSummary(result: ScrubResult): string {
  if (result.totalReplacements === 0) {
    return "No PII detected in clipboard";
  }

  const parts: string[] = [];
  for (const type of ALL_ENTITY_TYPES) {
    const count = result.countsByType[type];
    if (count > 0) {
      const label = ENTITY_LABELS[type];
      parts.push(`${count} ${label}`);
    }
  }

  const breakdown = parts.slice(0, 3).join(", ");
  const extra = parts.length > 3 ? `, +${parts.length - 3} more` : "";
  const noun = result.totalReplacements === 1 ? "entity" : "entities";
  return `Scrubbed ${result.totalReplacements} PII ${noun} (${breakdown}${extra}) — copied`;
}
