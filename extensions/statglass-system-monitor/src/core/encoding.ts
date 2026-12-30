// Base64 / UTF-8 helpers that don't depend on Buffer, btoa or TextEncoder (host-agnostic). Pure.

const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const B64_LOOKUP: Record<string, number> = Object.fromEntries([...B64].map((c, i) => [c, i]));

export function utf8Bytes(s: string): number[] {
  const out: number[] = [];
  for (const ch of s) {
    const cp = ch.codePointAt(0)!;
    if (cp < 0x80) out.push(cp);
    else if (cp < 0x800) out.push(0xc0 | (cp >> 6), 0x80 | (cp & 63));
    else if (cp < 0x10000) out.push(0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 63), 0x80 | (cp & 63));
    else out.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 63), 0x80 | ((cp >> 6) & 63), 0x80 | (cp & 63));
  }
  return out;
}

export function utf8Decode(bytes: ArrayLike<number>): string {
  let out = "";
  for (let i = 0; i < bytes.length;) {
    const b = bytes[i++];
    let cp: number;
    if (b < 0x80) cp = b;
    else if (b < 0xe0) cp = ((b & 31) << 6) | (bytes[i++] & 63);
    else if (b < 0xf0) cp = ((b & 15) << 12) | ((bytes[i++] & 63) << 6) | (bytes[i++] & 63);
    else cp = ((b & 7) << 18) | ((bytes[i++] & 63) << 12) | ((bytes[i++] & 63) << 6) | (bytes[i++] & 63);
    out += String.fromCodePoint(cp);
  }
  return out;
}

export function base64Encode(bytes: ArrayLike<number>): string {
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i],
      b = bytes[i + 1],
      c = bytes[i + 2];
    const n = (a << 16) | ((b ?? 0) << 8) | (c ?? 0);
    out +=
      B64[(n >> 18) & 63] +
      B64[(n >> 12) & 63] +
      (b === undefined ? "=" : B64[(n >> 6) & 63]) +
      (c === undefined ? "=" : B64[n & 63]);
  }
  return out;
}

/** Accepts standard or URL-safe base64, with or without padding. */
export function base64Decode(input: string): number[] {
  const s = input
    .replace(/-/g, "+")
    .replace(/_/g, "/")
    .replace(/[^A-Za-z0-9+/]/g, "");
  const out: number[] = [];
  for (let i = 0; i < s.length; i += 4) {
    const n =
      (B64_LOOKUP[s[i]] << 18) |
      ((B64_LOOKUP[s[i + 1]] ?? 0) << 12) |
      ((B64_LOOKUP[s[i + 2]] ?? 0) << 6) |
      (B64_LOOKUP[s[i + 3]] ?? 0);
    out.push((n >> 16) & 255);
    if (s[i + 2] !== undefined) out.push((n >> 8) & 255);
    if (s[i + 3] !== undefined) out.push(n & 255);
  }
  return out;
}

/** Decode a JWT payload without verifying it (display-only claims like email and plan). */
export function jwtPayload(token: string | undefined): Record<string, unknown> | undefined {
  if (!token) return undefined;
  const part = token.split(".")[1];
  if (!part) return undefined;
  try {
    return JSON.parse(utf8Decode(base64Decode(part))) as Record<string, unknown>;
  } catch {
    return undefined;
  }
}

/** The only image format that renders in both Raycast and Tinycast (Phase 0). */
export const svgDataUri = (svg: string) => `data:image/svg+xml;base64,${base64Encode(utf8Bytes(svg))}`;
