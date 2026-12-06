import { randomBytes as cryptoRandomBytes } from "node:crypto";

export const MIN_RANDOM_BYTES = 1;
export const MAX_RANDOM_BYTES = 128;

export class ByteSourceError extends Error {
  constructor() {
    super("Could not generate random bytes.");
    this.name = "ByteSourceError";
  }
}

export type ByteSource = (length: number) => Buffer;

export function readRandomBytes(length: number, source: ByteSource = cryptoRandomBytes): Buffer {
  if (!Number.isInteger(length) || length < MIN_RANDOM_BYTES || length > MAX_RANDOM_BYTES) {
    throw new ByteSourceError();
  }
  let produced: unknown;
  try {
    produced = source(length);
  } catch {
    throw new ByteSourceError();
  }
  if (!Buffer.isBuffer(produced) || produced.length !== length) {
    throw new ByteSourceError();
  }
  for (const byte of produced) {
    if (!Number.isInteger(byte) || byte < 0 || byte > 255) {
      throw new ByteSourceError();
    }
  }
  return Buffer.from(produced);
}
