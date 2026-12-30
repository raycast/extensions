import { createHash, randomBytes, randomInt, randomUUID } from "node:crypto";
import { normalizeCount } from "../../params";
import { joinLines } from "../../types";

export type GuidFormat = "withDash" | "noDash";
export type IdType = "uuidV4" | "uuidV4NoDash" | "uuidV7" | "ulid" | "cuid2" | "nanoid";

const CROCKFORD_BASE32 = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const NANOID_ALPHABET = "useandom-26T198340PX75pxJACKVERYMINDBUSHWOLF_GQZbfghjklqvwyzrict";
const LOWERCASE_LETTERS = "abcdefghijklmnopqrstuvwxyz";
let cuid2Counter = 0;

function generateUuidV7(): string {
  const bytes = randomBytes(16);
  const now = BigInt(Date.now());
  bytes[0] = Number((now >> 40n) & 0xffn);
  bytes[1] = Number((now >> 32n) & 0xffn);
  bytes[2] = Number((now >> 24n) & 0xffn);
  bytes[3] = Number((now >> 16n) & 0xffn);
  bytes[4] = Number((now >> 8n) & 0xffn);
  bytes[5] = Number(now & 0xffn);
  bytes[6] = (bytes[6] & 0x0f) | 0x70;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

function generateUlid(): string {
  let time = BigInt(Date.now());
  const timeChars = new Array<string>(10);
  for (let i = 9; i >= 0; i--) {
    timeChars[i] = CROCKFORD_BASE32[Number(time & 31n)];
    time >>= 5n;
  }
  const randBytes = randomBytes(10);
  let randBits = 0n;
  for (const byte of randBytes) {
    randBits = (randBits << 8n) | BigInt(byte);
  }
  const randChars = new Array<string>(16);
  for (let i = 15; i >= 0; i--) {
    randChars[i] = CROCKFORD_BASE32[Number(randBits & 31n)];
    randBits >>= 5n;
  }
  return timeChars.join("") + randChars.join("");
}

function generateCuid2(length = 24): string {
  const firstChar = LOWERCASE_LETTERS[randomInt(0, LOWERCASE_LETTERS.length)];
  const count = cuid2Counter++;
  const hash = createHash("sha256").update(`${Date.now()}:${count}:${process.pid}:`).update(randomBytes(32)).digest();
  const base36 = BigInt(`0x${hash.toString("hex")}`).toString(36);
  return firstChar + base36.padStart(length - 1, "0").slice(0, length - 1);
}

function generateNanoId(size = 21): string {
  const bytes = randomBytes(size);
  let id = "";
  for (let i = 0; i < size; i++) {
    id += NANOID_ALPHABET[bytes[i] & 63];
  }
  return id;
}

export function generateIds(type: IdType, count: number): string {
  const n = normalizeCount(count);
  return joinLines(
    Array.from({ length: n }, () => {
      switch (type) {
        case "uuidV4":
          return randomUUID();
        case "uuidV4NoDash":
          return randomUUID().replace(/-/g, "");
        case "uuidV7":
          return generateUuidV7();
        case "ulid":
          return generateUlid();
        case "cuid2":
          return generateCuid2();
        case "nanoid":
          return generateNanoId();
        default:
          throw new Error(`Unknown ID type: "${String(type)}".`);
      }
    }),
  );
}

export function generateGuids(format: GuidFormat, count: number): string {
  return generateIds(format === "noDash" ? "uuidV4NoDash" : "uuidV4", count);
}

export function compressIpv6(parts: string[]): string {
  let bestStart = -1;
  let bestLen = 0;
  let curStart = -1;
  let curLen = 0;

  for (let i = 0; i < parts.length; i++) {
    if (parts[i] === "0") {
      if (curStart === -1) {
        curStart = i;
        curLen = 1;
      } else {
        curLen++;
      }
      if (curLen > bestLen) {
        bestStart = curStart;
        bestLen = curLen;
      }
    } else {
      curStart = -1;
      curLen = 0;
    }
  }

  if (bestLen < 2) {
    return parts.join(":");
  }

  const head = parts.slice(0, bestStart).join(":");
  const tail = parts.slice(bestStart + bestLen).join(":");
  return `${head}::${tail}`;
}

export function generateRandomIps(type: "ipv4" | "ipv6", count: number): string {
  const n = normalizeCount(count);
  return joinLines(
    Array.from({ length: n }, () => {
      if (type === "ipv4") {
        return [1, 2, 3, 4].map(() => Math.floor(Math.random() * 256)).join(".");
      }
      const parts = Array.from({ length: 8 }, () => Math.floor(Math.random() * 0x10000).toString(16));
      return compressIpv6(parts);
    }),
  );
}
