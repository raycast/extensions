import { ByteSourceError, readRandomBytes, type ByteSource } from "./bytes";
import {
  applicationByteLength,
  applicationDefaultBytes,
  applicationMinimumBytes,
  type ApplicationPreset,
} from "./developer-settings";

export const APPLICATION_SECRET_NOTE =
  "This is a random secret for software you control. It is not an API key issued by another service.";

export { applicationDefaultBytes, applicationMinimumBytes };

export function generateApplicationSecret(
  preset: ApplicationPreset,
  byteLength: number,
  source?: ByteSource,
): { bytes: Buffer; entropyBits: number } {
  if (applicationByteLength(preset, byteLength) === null) {
    throw new ByteSourceError();
  }
  const bytes = readRandomBytes(byteLength, source);
  return { bytes, entropyBits: byteLength * 8 };
}
