import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

function hexToBigInt(hex: string): bigint {
  return BigInt(`0x${hex}`);
}

function modPow(base: bigint, exponent: bigint, modulus: bigint): bigint {
  let result = 1n;
  let b = base % modulus;
  let e = exponent;
  while (e > 0n) {
    if (e & 1n) result = (result * b) % modulus;
    e >>= 1n;
    b = (b * b) % modulus;
  }
  return result;
}

function bytesToBigInt(bytes: Uint8Array): bigint {
  let hex = "";
  for (const byte of bytes) hex += byte.toString(16).padStart(2, "0");
  return hex ? BigInt(`0x${hex}`) : 0n;
}

/**
 * RSA encryption with PKCS#1 v1.5 (type 2) padding, returned as lowercase hex.
 * The router hands out the modulus and exponent as hex strings.
 */
export function rsaEncrypt(data: string, nHex: string, eHex: string): string {
  const n = hexToBigInt(nHex);
  const e = hexToBigInt(eHex);
  const size = Math.ceil(n.toString(16).length / 2);
  const message = Buffer.from(data, "utf8");
  if (message.length > size - 11) {
    throw new Error("Text is too long for the router's encryption key.");
  }

  const padding = Buffer.alloc(size - message.length - 3);
  for (let i = 0; i < padding.length; i++) {
    let byte = 0;
    while (byte === 0) byte = randomBytes(1)[0];
    padding[i] = byte;
  }
  const block = Buffer.concat([Buffer.from([0x00, 0x02]), padding, Buffer.from([0x00]), message]);
  return modPow(bytesToBigInt(block), e, n)
    .toString(16)
    .padStart(size * 2, "0");
}

export function md5Hex(text: string): string {
  return createHash("md5").update(text, "utf8").digest("hex");
}

/** AES-128-CBC session key, as the router's web UI creates it: 16 hex characters used as raw key bytes. */
export class AesSession {
  constructor(
    readonly key = randomBytes(8).toString("hex"),
    readonly iv = randomBytes(8).toString("hex"),
  ) {}

  encrypt(text: string): string {
    const cipher = createCipheriv("aes-128-cbc", Buffer.from(this.key, "latin1"), Buffer.from(this.iv, "latin1"));
    return Buffer.concat([cipher.update(text, "utf8"), cipher.final()]).toString("base64");
  }

  decrypt(base64: string): string {
    const decipher = createDecipheriv("aes-128-cbc", Buffer.from(this.key, "latin1"), Buffer.from(this.iv, "latin1"));
    return Buffer.concat([decipher.update(Buffer.from(base64, "base64")), decipher.final()]).toString("utf8");
  }

  /** Signature the router checks on every encrypted request: RSA over 53-character chunks. */
  signature(seq: number, isLogin: boolean, hash: string, nHex: string, eHex: string): string {
    const text = isLogin ? `k=${this.key}&i=${this.iv}&h=${hash}&s=${seq}` : `h=${hash}&s=${seq}`;
    let sign = "";
    for (let pos = 0; pos < text.length; pos += 53) {
      sign += rsaEncrypt(text.slice(pos, pos + 53), nHex, eHex);
    }
    return sign;
  }
}
