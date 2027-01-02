import { mkdir, rm, writeFile } from "node:fs/promises";
import { basename, join, relative } from "node:path";
import type { ConflictHandlers, CreateResult } from "../filesystem/create";
import { publishTemp, tempPathIn } from "../filesystem/transfer";
import { runFile } from "../shell/run";
import { buildManifest } from "./manifest";
import { filesToSearch } from "./search";
import { directoryTree } from "./tree";

/**
 * A project snapshot folder: TREE.md, SHA256SUMS and a zip of the project's files, leaving out
 * .gitignore'd and generated folders. Written to `destDir` under a free name.
 */
export async function createSnapshot(
  root: string,
  destDir: string,
  handlers: ConflictHandlers,
  signal?: AbortSignal,
): Promise<CreateResult> {
  const staging = tempPathIn(destDir);
  await mkdir(staging);
  try {
    const tree = await directoryTree(root, { maxDepth: 20, maxEntries: 20_000 });
    await writeFile(join(staging, "TREE.md"), `# ${basename(root)}\n\n\`\`\`\n${tree.text}\`\`\`\n`);
    await writeFile(join(staging, "SHA256SUMS"), await buildManifest(root, [root], signal));
    const files = (await filesToSearch([root], { signal })).map((f) => `./${relative(root, f)}`);
    const zip = join(staging, `${basename(root)}.zip`);
    // zip adds to an existing archive, so large projects go in chunks below the argument limit.
    for (let i = 0; i < files.length; i += 400) {
      await runFile("/usr/bin/zip", ["-q", "-y", "-X", zip, ...files.slice(i, i + 400)], {
        cwd: root,
        timeoutMs: 30 * 60 * 1000,
        signal,
      });
    }
    const date = new Date().toISOString().slice(0, 10);
    return await publishTemp(staging, destDir, `${basename(root)} snapshot ${date}`, handlers, true);
  } catch (error) {
    await rm(staging, { recursive: true, force: true }).catch(() => undefined);
    throw error;
  }
}
