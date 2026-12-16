/**
 * A reader for binary property lists (`bplist00`) and the `NSKeyedArchiver` archives Photos keeps
 * in its database, enough to read the place it stores with each item. Format: Apple's CFBinaryPList.c.
 */

/** A reference between the objects of a keyed archive. */
export class Uid {
  constructor(readonly value: number) {}
}

export type PlistValue =
  null | boolean | number | string | Date | Buffer | Uid | PlistValue[] | { [key: string]: PlistValue };

/** Seconds from 1970 to 2001-01-01, the epoch of a plist date. */
export const APPLE_EPOCH = 978307200;

export function parseBinaryPlist(data: Buffer): PlistValue {
  if (data.length < 40 || data.toString("latin1", 0, 8) !== "bplist00") throw new Error("Not a binary plist");
  const trailer = data.subarray(data.length - 32);
  const offsetSize = trailer[6];
  const refSize = trailer[7];
  const count = Number(trailer.readBigUInt64BE(8));
  const top = Number(trailer.readBigUInt64BE(16));
  const table = Number(trailer.readBigUInt64BE(24));
  if (!offsetSize || !refSize || table + count * offsetSize > data.length - 32) throw new Error("Damaged binary plist");

  const uint = (at: number, size: number) => {
    if (at + size > data.length) throw new Error("Damaged binary plist");
    if (size <= 6) return data.readUIntBE(at, size);
    let value = 0n;
    for (let i = 0; i < size; i++) value = (value << 8n) | BigInt(data[at + i]);
    return Number(value);
  };
  const parsed = new Map<number, PlistValue>();

  const object = (ref: number, depth: number): PlistValue => {
    if (ref >= count || depth > 64) throw new Error("Damaged binary plist");
    const cached = parsed.get(ref);
    if (cached !== undefined) return cached;
    const at = uint(table + ref * offsetSize, offsetSize);
    const marker = data[at];
    const type = marker >> 4;
    const info = marker & 0x0f;
    // A length too big for the marker's low nibble follows it as an integer object.
    const length = (): [number, number] => {
      if (info !== 0x0f) return [info, at + 1];
      const size = 1 << (data[at + 1] & 0x0f);
      return [uint(at + 2, size), at + 2 + size];
    };
    const refs = (from: number, n: number) => Array.from({ length: n }, (_, i) => uint(from + i * refSize, refSize));
    let value: PlistValue;
    switch (type) {
      case 0x0:
        value = info === 0x8 ? false : info === 0x9 ? true : null;
        break;
      case 0x1: {
        const size = 1 << info;
        value =
          size === 8
            ? Number(data.readBigInt64BE(at + 1))
            : size > 8
              ? Number(data.readBigInt64BE(at + 1 + size - 8))
              : uint(at + 1, size);
        break;
      }
      case 0x2:
        value = info === 2 ? data.readFloatBE(at + 1) : data.readDoubleBE(at + 1);
        break;
      case 0x3:
        value = new Date((data.readDoubleBE(at + 1) + APPLE_EPOCH) * 1000);
        break;
      case 0x4: {
        const [n, from] = length();
        value = Buffer.from(data.subarray(from, from + n));
        break;
      }
      case 0x5: {
        const [n, from] = length();
        value = data.toString("latin1", from, from + n);
        break;
      }
      case 0x6: {
        const [n, from] = length();
        const utf16 = Buffer.from(data.subarray(from, from + n * 2));
        value = utf16.swap16().toString("utf16le");
        break;
      }
      case 0x8:
        value = new Uid(uint(at + 1, info + 1));
        break;
      case 0xa:
      case 0xc: {
        const [n, from] = length();
        value = refs(from, n).map((r) => object(r, depth + 1));
        break;
      }
      case 0xd: {
        const [n, from] = length();
        const keys = refs(from, n);
        const values = refs(from + n * refSize, n);
        const dict: { [key: string]: PlistValue } = {};
        keys.forEach((k, i) => {
          dict[String(object(k, depth + 1))] = object(values[i], depth + 1);
        });
        value = dict;
        break;
      }
      default:
        throw new Error(`Unsupported binary plist object 0x${marker.toString(16)}`);
    }
    parsed.set(ref, value);
    return value;
  };

  return object(top, 0);
}

const isDict = (value: PlistValue | undefined): value is { [key: string]: PlistValue } =>
  typeof value === "object" &&
  value !== null &&
  !Array.isArray(value) &&
  !(value instanceof Uid) &&
  !(value instanceof Date) &&
  !Buffer.isBuffer(value);

/**
 * The root object of an `NSKeyedArchiver` archive as plain values: objects become dictionaries of
 * their fields, arrays and dictionaries their contents, `$null` null.
 */
export function unarchive(data: Buffer): PlistValue {
  const archive = parseBinaryPlist(data);
  if (!isDict(archive) || !Array.isArray(archive.$objects) || !isDict(archive.$top))
    throw new Error("Not a keyed archive");
  const objects = archive.$objects;
  const resolve = (value: PlistValue, depth: number): PlistValue => {
    if (depth > 32) return null;
    if (value instanceof Uid) {
      const target = objects[value.value];
      return target === "$null" || target === undefined ? null : resolve(target, depth + 1);
    }
    if (Array.isArray(value)) return value.map((item) => resolve(item, depth + 1));
    if (!isDict(value)) return value;
    if (Array.isArray(value["NS.keys"]) && Array.isArray(value["NS.objects"])) {
      const keys = value["NS.keys"];
      const dict: { [key: string]: PlistValue } = {};
      value["NS.objects"].forEach((item, i) => {
        dict[String(resolve(keys[i], depth + 1))] = resolve(item, depth + 1);
      });
      return dict;
    }
    if (Array.isArray(value["NS.objects"])) return resolve(value["NS.objects"], depth + 1);
    if ("NS.string" in value) return resolve(value["NS.string"], depth + 1);
    const fields: { [key: string]: PlistValue } = {};
    for (const [key, item] of Object.entries(value)) if (key !== "$class") fields[key] = resolve(item, depth + 1);
    return fields;
  };
  return resolve(archive.$top.root ?? null, 0);
}
