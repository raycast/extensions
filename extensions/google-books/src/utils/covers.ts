import { mkdir, writeFile } from "fs/promises";
import { homedir } from "os";
import { join } from "path";

export async function fetchCoverBuffer(url: string): Promise<Buffer> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Failed to fetch cover: ${response.status} ${response.statusText}`);
  }
  return Buffer.from(await response.arrayBuffer());
}

/** Saves to Downloads without overwriting: a second copy becomes "name 2.jpg". Returns the path it used. */
export async function saveCoverToDownloads(name: string, buffer: Buffer): Promise<string> {
  const folder = join(homedir(), "Downloads");
  await mkdir(folder, { recursive: true });
  for (let copy = 1; ; copy++) {
    const filePath = join(folder, copy === 1 ? `${name}.jpg` : `${name} ${copy}.jpg`);
    try {
      await writeFile(filePath, buffer, { flag: "wx" });
      return filePath;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    }
  }
}
