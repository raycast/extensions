import { ByteSourceError, readRandomBytes, type ByteSource } from "./bytes";
import { aesByteLength, type AesBits } from "./developer-settings";

export const AES_KEY_NOTE = "This is raw key material. Generating it does not encrypt anything.";

export function generateAesKey(
  bits: AesBits,
  source?: ByteSource,
): { bytes: Buffer; entropyBits: number; bits: AesBits } {
  const byteLength = aesByteLength(bits);
  if (byteLength === null) {
    throw new ByteSourceError();
  }
  const bytes = readRandomBytes(byteLength, source);
  return { bytes, entropyBits: byteLength * 8, bits };
}
