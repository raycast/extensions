/**
 * The payload of a JWT, decoded but NOT verified; null for anything that isn't a three-part
 * token with a JSON payload.
 */
export function decodeJwtPayload<T = Record<string, unknown>>(jwt: string): T | null {
  try {
    const segments = jwt.split(".");
    if (segments.length !== 3) return null;
    // Node's base64url decoder takes the payload with or without padding.
    const json = Buffer.from(segments[1], "base64url").toString("utf-8");
    return JSON.parse(json) as T;
  } catch {
    return null;
  }
}
