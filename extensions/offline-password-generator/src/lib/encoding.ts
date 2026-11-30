export type ByteEncoding = "hex" | "base64" | "base64url";

export type EncodeOptions = {
  encoding: ByteEncoding;
  hexUppercase: boolean;
  base64Padding: boolean;
};

export const DECODE_ERROR = "That value could not be decoded.";

const HEX = /^[0-9a-fA-F]*$/u;
const BASE64_BODY = /^[A-Za-z0-9+/]*$/u;
const BASE64URL_BODY = /^[A-Za-z0-9\-_]*$/u;

export function encodeBytes(bytes: Buffer, options: EncodeOptions): string {
  if (options.encoding === "hex") {
    const hex = bytes.toString("hex");
    return options.hexUppercase ? hex.toUpperCase() : hex;
  }
  if (options.encoding === "base64") {
    const encoded = bytes.toString("base64");
    return options.base64Padding ? encoded : encoded.replace(/=+$/u, "");
  }
  const encoded = bytes.toString("base64url");
  return options.base64Padding ? withPadding(encoded) : encoded.replace(/=+$/u, "");
}

export function decodeBytes(
  value: string,
  options: EncodeOptions,
): { ok: true; bytes: Buffer } | { ok: false; message: typeof DECODE_ERROR } {
  if (options.encoding === "hex") {
    if (value.length % 2 !== 0 || !HEX.test(value)) {
      return { ok: false, message: DECODE_ERROR };
    }
    const bytes = Buffer.from(value, "hex");
    if (bytes.toString("hex") !== value.toLowerCase()) {
      return { ok: false, message: DECODE_ERROR };
    }
    return { ok: true, bytes };
  }
  const decoded = decodeBase64(value, options.encoding === "base64url", options.base64Padding);
  if (decoded === null) {
    return { ok: false, message: DECODE_ERROR };
  }
  return { ok: true, bytes: decoded };
}

function withPadding(value: string): string {
  const bare = value.replace(/=+$/u, "");
  return bare + "=".repeat((4 - (bare.length % 4)) % 4);
}

function decodeBase64(value: string, url: boolean, requirePadding: boolean): Buffer | null {
  const padIndex = value.indexOf("=");
  if (padIndex !== -1 && !/^=+$/u.test(value.slice(padIndex))) {
    return null;
  }
  const padding = padIndex === -1 ? 0 : value.length - padIndex;
  if (padding > 2) {
    return null;
  }
  const body = padIndex === -1 ? value : value.slice(0, padIndex);
  if (!(url ? BASE64URL_BODY : BASE64_BODY).test(body)) {
    return null;
  }
  if (body.length % 4 === 1) {
    return null;
  }
  const expectedPadding = (4 - (body.length % 4)) % 4;
  if (requirePadding) {
    if (padding !== expectedPadding) {
      return null;
    }
  } else if (padding !== 0) {
    return null;
  }
  const padded = body + "=".repeat(expectedPadding);
  const normalized = url ? padded.replaceAll("-", "+").replaceAll("_", "/") : padded;
  const bytes = Buffer.from(normalized, "base64");
  const canonical = encodeBytes(bytes, {
    encoding: url ? "base64url" : "base64",
    hexUppercase: false,
    base64Padding: requirePadding,
  });
  if (canonical !== value) {
    return null;
  }
  return bytes;
}
