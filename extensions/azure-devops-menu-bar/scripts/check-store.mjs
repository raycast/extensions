import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";

const root = new URL("../", import.meta.url);

const pngSize = (bytes, width, height) =>
  bytes.length >= 33 &&
  bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) &&
  bytes.toString("ascii", 12, 16) === "IHDR" &&
  bytes.readUInt32BE(16) === width &&
  bytes.readUInt32BE(20) === height;

export async function storeProblems(manifest, meta, read) {
  const problems = [];
  if (!manifest.author || manifest.author.startsWith("REPLACE_WITH_")) {
    problems.push("Set package.json → author to your Raycast account username.");
  }
  if (!meta.githubOwner || meta.githubOwner.startsWith("REPLACE_WITH_")) {
    problems.push("Set store.json → githubOwner to the owner of the public GitHub repository.");
  }
  if (!pngSize(await read(`assets/${manifest.icon}`), 512, 512)) problems.push("Add a 512 × 512 PNG extension icon.");
  for (const shot of meta.screenshots) {
    if (!pngSize(await read(`metadata/${shot}`), 2000, 1250)) {
      problems.push(`Capture metadata/${shot} with Raycast Capture Window → Save to Metadata (2000 × 1250 PNG).`);
    }
  }
  return problems;
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const read = async (path) => {
    try {
      return await readFile(new URL(path, root));
    } catch (error) {
      if (error?.code === "ENOENT") return Buffer.alloc(0);
      throw error;
    }
  };
  const problems = await storeProblems(
    JSON.parse(await read("package.json")),
    JSON.parse(await read("store.json")),
    read,
  );
  if (problems.length) {
    process.stderr.write(`Not ready for Raycast Store submission:\n${problems.map((p) => `- ${p}`).join("\n")}\n`);
    process.exitCode = 1;
  }
}
