import { createHmac, timingSafeEqual } from "node:crypto";
import { decodeBase64Strict, isPlainObject } from "./shared";

export type JwtDirection = "decode" | "encodeHS256" | "encodeUnsigned";

function decodeJwtSegment(segment: string, label: string): Record<string, unknown> {
  if (!/^[A-Za-z0-9\-_]+={0,2}$/.test(segment)) {
    throw new Error(`Invalid JWT ${label}: invalid base64url characters.`);
  }
  let decodedText: string;
  try {
    decodedText = decodeBase64Strict(segment, true);
  } catch {
    throw new Error(`Invalid JWT ${label}: failed to decode base64url.`);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(decodedText);
  } catch {
    throw new Error(`Invalid JWT ${label}: not valid JSON.`);
  }
  if (!isPlainObject(parsed)) {
    throw new Error(`Invalid JWT ${label}: expected a JSON object.`);
  }
  return parsed;
}

function getSignatureStatus(
  header: Record<string, unknown>,
  signingInput: string,
  signatureSegment: string,
  secret?: string,
): string {
  if (!secret || secret.length === 0) {
    return "Signature: Not verified";
  }
  const alg = typeof header.alg === "string" ? header.alg : "";
  if (alg !== "HS256") {
    return `Signature: Not verified (unsupported alg: ${alg || "unknown"})`;
  }
  const expectedB64 = Buffer.from(createHmac("sha256", secret).update(signingInput).digest("base64url"), "utf8");
  const actualB64 = Buffer.from(signatureSegment, "utf8");
  const isValid = expectedB64.length === actualB64.length && timingSafeEqual(expectedB64, actualB64);
  return isValid ? "Signature: Valid (HS256)" : "Signature: Invalid (HS256)";
}

export function decodeJwtWithStatus(input: string, secret?: string): { output: string; signatureStatus: string } {
  const stripped = input
    .trim()
    .replace(/^Bearer\s+/i, "")
    .trim();
  if (stripped === "") {
    throw new Error("Invalid JWT: input is empty.");
  }
  const parts = stripped.split(".");
  if (parts.length !== 3) {
    throw new Error("Invalid JWT: expected 3 dot-separated segments (header.payload.signature).");
  }
  const header = decodeJwtSegment(parts[0], "header");
  const payload = decodeJwtSegment(parts[1], "payload");

  const claimsInfo: Record<string, unknown> = {};
  for (const claim of ["iat", "exp", "nbf"] as const) {
    const value = payload[claim];
    if (typeof value === "number" && Number.isFinite(value)) {
      claimsInfo[claim] = new Date(value * 1000).toISOString();
    }
  }
  if (typeof payload.exp === "number" && Number.isFinite(payload.exp)) {
    claimsInfo.expired = payload.exp * 1000 <= Date.now();
  }

  const signatureStatus = getSignatureStatus(header, `${parts[0]}.${parts[1]}`, parts[2], secret);

  return {
    output: JSON.stringify({ header, payload, claimsInfo, signatureStatus }, null, 2),
    signatureStatus,
  };
}

export function decodeJwt(input: string, secret?: string): string {
  return decodeJwtWithStatus(input, secret).output;
}

function isJwtEnvelope(
  obj: Record<string, unknown>,
): obj is { header: Record<string, unknown>; payload: Record<string, unknown> } {
  const keys = Object.keys(obj);
  const allowedKeys = new Set(["header", "payload", "claimsInfo", "signatureStatus"]);
  return (
    keys.length >= 2 && keys.every((k) => allowedKeys.has(k)) && isPlainObject(obj.header) && isPlainObject(obj.payload)
  );
}

export function encodeJwt(input: string, direction: "encodeHS256" | "encodeUnsigned", secret?: string): string {
  const trimmed = input.trim();
  if (trimmed === "") {
    throw new Error("JWT payload input is empty.");
  }
  if (direction === "encodeHS256" && (!secret || secret.length === 0)) {
    throw new Error("A signing secret is required for HS256 JWT encoding.");
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    throw new Error(`Invalid JSON input for JWT: ${message}`);
  }
  if (!isPlainObject(parsed)) {
    throw new Error("JWT input must be a JSON object.");
  }

  let header: Record<string, unknown>;
  let payload: Record<string, unknown>;
  if (isJwtEnvelope(parsed)) {
    header = { ...parsed.header };
    payload = parsed.payload;
  } else {
    header = { typ: "JWT" };
    payload = parsed;
  }

  if (typeof header.typ === "undefined") {
    header.typ = "JWT";
  }
  header.alg = direction === "encodeHS256" ? "HS256" : "none";

  const encodedHeader = Buffer.from(JSON.stringify(header), "utf8").toString("base64url");
  const encodedPayload = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const signingInput = `${encodedHeader}.${encodedPayload}`;

  if (direction === "encodeUnsigned") {
    return `${signingInput}.`;
  }

  const signature = createHmac("sha256", secret!).update(signingInput).digest("base64url");
  return `${signingInput}.${signature}`;
}

export function transformJwt(input: string, direction: JwtDirection, secret?: string): string {
  if (direction === "decode") {
    return decodeJwt(input, secret);
  }
  return encodeJwt(input, direction, secret);
}
