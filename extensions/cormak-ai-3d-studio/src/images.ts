import { constants } from "node:fs";
import { open } from "node:fs/promises";
import { lookup } from "node:dns/promises";
import { get } from "node:https";
import { BlockList, isIPv4 } from "node:net";
import { fileURLToPath } from "node:url";
import { InputError, type ImageInput } from "./wire.ts";

export const maxPhotoBytes = 2_250_000;

const privateAddresses = new BlockList();
for (const [address, block] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.88.99.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 3],
] as const) {
  privateAddresses.addSubnet(address, block);
}
export const isPublicAddress = (value: string) =>
  isIPv4(value) && !privateAddresses.check(value);

export function imageUrl(value: string) {
  try {
    const url = new URL(value.trim());
    if (
      url.protocol === "https:" &&
      url.port === "" &&
      !url.username &&
      !url.password &&
      !url.hash &&
      url.hostname.includes(".") &&
      !url.hostname.endsWith(".local") &&
      (!isIPv4(url.hostname) || isPublicAddress(url.hostname))
    )
      return url;
  } catch {
    // The same error covers malformed and disallowed URLs.
  }
  throw new InputError("Enter a direct public HTTPS image URL.");
}

export function photo(bytes: Buffer): ImageInput {
  if (bytes.length > maxPhotoBytes)
    throw new InputError("Each photo must be at most 2.25 MB.");
  let mime: string | undefined;
  if (
    bytes.length >= 33 &&
    bytes
      .subarray(0, 8)
      .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) &&
    bytes.toString("ascii", 12, 16) === "IHDR" &&
    bytes.readUInt32BE(16) > 0 &&
    bytes.readUInt32BE(20) > 0 &&
    bytes.readUInt32BE(16) <= 8192 &&
    bytes.readUInt32BE(20) <= 8192
  )
    mime = "image/png";
  if (
    bytes.length > 4 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff &&
    bytes[bytes.length - 2] === 0xff &&
    bytes[bytes.length - 1] === 0xd9
  )
    mime = "image/jpeg";
  if (
    bytes.length >= 22 &&
    bytes.toString("ascii", 0, 4) === "RIFF" &&
    bytes.readUInt32LE(4) + 8 === bytes.length &&
    bytes.toString("ascii", 8, 12) === "WEBP"
  )
    mime = "image/webp";
  if (!mime) throw new InputError("Choose a valid PNG, JPEG, or WebP image.");
  return { mime_type: mime, data: bytes.toString("base64") };
}

export async function readPhoto(path: string) {
  const file = await open(
    path,
    constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
  ).catch(() => {
    throw new InputError("Raycast could not read the selected image.");
  });
  try {
    const info = await file.stat();
    if (!info.isFile()) throw new InputError("Select an image file.");
    if (info.size > maxPhotoBytes)
      throw new InputError("Each photo must be at most 2.25 MB.");
    const bytes = Buffer.alloc(info.size + 1);
    const { bytesRead } = await file.read({
      buffer: bytes,
      offset: 0,
      length: bytes.length,
      position: 0,
    });
    if (bytesRead !== info.size)
      throw new InputError(
        "The image changed while reading it. Select it again.",
      );
    return photo(bytes.subarray(0, bytesRead));
  } finally {
    await file.close();
  }
}

export function readClipboardPhoto(file: string) {
  return readPhoto(file.startsWith("file:") ? fileURLToPath(file) : file);
}

export async function importPhoto(value: string) {
  const url = imageUrl(value);
  const addresses = await lookup(url.hostname, { all: true, family: 4 });
  if (
    !addresses.length ||
    addresses.some((item) => !isPublicAddress(item.address))
  ) {
    throw new InputError("Use an image URL on a public host.");
  }
  // The HTTPS connection uses the checked address while TLS still verifies
  // the original hostname. The URL is never sent to the Cormak API.
  return new Promise<ImageInput>((resolve, reject) => {
    const req = get(
      url,
      {
        family: 4,
        lookup: (_host, _options, callback) =>
          callback(null, addresses[0].address, 4),
        signal: AbortSignal.timeout(12_000),
        headers: { Accept: "image/png, image/jpeg, image/webp" },
      },
      (response) => {
        if (
          response.statusCode !== 200 ||
          Number(response.headers["content-length"]) > maxPhotoBytes
        ) {
          response.destroy();
          reject(
            new InputError(
              "Use a direct image URL that returns a file up to 2.25 MB.",
            ),
          );
          return;
        }
        const chunks: Buffer[] = [];
        let length = 0;
        response.on("error", reject);
        response.on("data", (chunk: Buffer) => {
          length += chunk.length;
          if (length > maxPhotoBytes) {
            response.destroy(
              new InputError("Each photo must be at most 2.25 MB."),
            );
            return;
          }
          chunks.push(chunk);
        });
        response.on("end", () => {
          try {
            resolve(photo(Buffer.concat(chunks, length)));
          } catch (error) {
            reject(error);
          }
        });
      },
    );
    req.on("error", reject);
  });
}
