import { constants } from "node:fs";
import { open } from "node:fs/promises";
import { MAX_IMAGE_BYTES } from "./protocol.js";

export async function bytesAt(path: string, privateFile = false): Promise<Buffer> {
  const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const stat = await file.stat();
    if (!stat.isFile() || stat.size < 1 || stat.size > MAX_IMAGE_BYTES)
      throw new Error("Choose a PNG, JPEG or WebP image up to 4 MiB.");
    if (privateFile && ((stat.mode & 0o077) !== 0 || stat.uid !== process.getuid?.()))
      throw new Error("The cached image must be private and owned by you.");
    const buffer = Buffer.alloc(stat.size + 1);
    let size = 0;
    while (size < buffer.length) {
      const { bytesRead } = await file.read(buffer, size, buffer.length - size, null);
      if (!bytesRead) break;
      size += bytesRead;
    }
    if (size !== stat.size || size > MAX_IMAGE_BYTES)
      throw new Error("The image changed while being read. Choose it again.");
    return buffer.subarray(0, size);
  } finally {
    await file.close();
  }
}
