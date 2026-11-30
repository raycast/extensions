import { ByteSourceError, readRandomBytes, type ByteSource } from "./bytes";
import { MAX_TOKEN_BYTES, MIN_TOKEN_BYTES } from "./developer-settings";

export const TOKEN_NOTE = "Encoding does not change entropy.";

export function generateToken(byteLength: number, source?: ByteSource): { bytes: Buffer; entropyBits: number } {
  if (!Number.isInteger(byteLength) || byteLength < MIN_TOKEN_BYTES || byteLength > MAX_TOKEN_BYTES) {
    throw new ByteSourceError();
  }
  const bytes = readRandomBytes(byteLength, source);
  return { bytes, entropyBits: byteLength * 8 };
}
