import { PBKDF2_ITERATIONS } from "./constants";
import { uint8ArrayToArrayBuffer } from "./encoding";

export async function pbkdf2Sha256(
  password: Uint8Array,
  salt: Uint8Array,
  iterations: number = PBKDF2_ITERATIONS,
  dkLenBytes: number,
): Promise<Uint8Array> {
  const passwordBuffer = uint8ArrayToArrayBuffer(password);
  const saltBuffer = uint8ArrayToArrayBuffer(salt);
  const baseKey = await crypto.subtle.importKey("raw", passwordBuffer, "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      hash: "SHA-256",
      salt: saltBuffer,
      iterations,
    },
    baseKey,
    dkLenBytes * 8,
  );
  return new Uint8Array(bits);
}
