import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, rm, writeFile, rmdir, unlink } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { FEED_URL, normalizeNotes, type RaycastEntry } from "./feed";
import { isRecord } from "./utils";

const unzip = promisify(execFile);
const maxBytes = 1024 * 1024;
const slugPattern = /^[a-z0-9][a-z0-9-]{0,63}$/;
export function canInstallSkill(entry: RaycastEntry, feedUrl: string) {
  return (
    feedUrl === FEED_URL &&
    entry.category === "skills" &&
    entry.downloadTrust === "first-party" &&
    entry.installable &&
    slugPattern.test(entry.slug)
  );
}

export async function download(
  route: string,
  fetchFn: typeof fetch,
  fallback?: string,
): Promise<Buffer> {
  const response = await fetchFn(new URL(route, FEED_URL), {
    redirect: "error",
    signal: AbortSignal.timeout(15000),
  });
  if (fallback && response.status >= 500) {
    await response.body?.cancel();
    return download(fallback, fetchFn);
  }
  if (!response.ok || !response.body)
    throw new Error(`Resource download failed (HTTP ${response.status}).`);
  let size = 0;
  const chunks: Uint8Array[] = [];
  const reader = response.body.getReader();
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > maxBytes) throw new Error("Resource download is too large.");
      chunks.push(value);
    }
  } finally {
    await reader.cancel();
  }
  return Buffer.concat(chunks);
}

export function checkedSkillFiles(names: string[], slug: string) {
  if (
    !slugPattern.test(slug) ||
    names.length > 20 ||
    !names.includes(slug + "/SKILL.md") ||
    new Set(names.map((n) => n.toLowerCase())).size !== names.length
  )
    throw new Error("Unexpected skill archive structure.");
  return names
    .filter((n) => n !== slug + "/" && n !== slug + "/references/")
    .map((name) => {
      const relative = name.slice(slug.length + 1);
      if (
        !name.startsWith(slug + "/") ||
        !(
          relative === "SKILL.md" ||
          /^references\/[a-zA-Z0-9_-]+\.md$/.test(relative)
        )
      )
        throw new Error(
          "Only skill instructions and Markdown references are supported.",
        );
      return relative;
    });
}

export async function prepareSkill(
  entry: RaycastEntry,
  feedUrl: string,
  fetchFn = fetch,
) {
  if (!canInstallSkill(entry, feedUrl))
    throw new Error("Choose a HeyClaude-hosted skill.");
  const { slug } = entry;
  const detail: unknown = JSON.parse(
    (await download(`/data/raycast/skills/${slug}.json`, fetchFn)).toString(
      "utf8",
    ),
  );
  if (
    !isRecord(detail) ||
    detail.category !== "skills" ||
    detail.slug !== slug ||
    detail.downloadTrust !== "first-party" ||
    detail.packageVerified !== true ||
    !isRecord(detail.trustSignals) ||
    typeof detail.trustSignals.packageChecksum !== "string" ||
    !/^[0-9a-f]{64}$/.test(detail.trustSignals.packageChecksum)
  )
    throw new Error("No verified skill package is available.");
  const bytes = await download(`/downloads/skills/${slug}.zip`, fetchFn);
  const digest = createHash("sha256").update(bytes).digest("hex");
  if (digest !== detail.trustSignals.packageChecksum)
    throw new Error("Skill checksum mismatch. Refresh and retry.");
  const temp = await mkdtemp(path.join(os.tmpdir(), "heyclaude-skill-"));
  try {
    const archive = path.join(temp, "skill.zip");
    await writeFile(archive, bytes, { flag: "wx", mode: 0o600 });
    // Read only explicitly allowed members to stdout. Never let unzip write paths.
    const read = async (...args: string[]) =>
      (
        await unzip("/usr/bin/unzip", args, {
          timeout: 5000,
          maxBuffer: maxBytes,
          env: { LC_ALL: "C" },
        })
      ).stdout;
    const names = (await read("-Z1", archive)).trimEnd().split("\n");
    const files = new Map<string, string>();
    let total = 0;
    for (const relative of checkedSkillFiles(names, slug)) {
      const text = await read("-p", archive, slug + "/" + relative);
      total += Buffer.byteLength(text);
      if (total > maxBytes || !text.trim() || text.includes("\0"))
        throw new Error("Invalid skill text.");
      files.set(relative, text);
    }
    const instructions = files.get("SKILL.md")!;
    const frontmatter =
      instructions.match(/^---\r?\n([\s\S]+?)\r?\n---(?:\r?\n|$)/)?.[1] ?? "";
    if (
      frontmatter.match(/^name:[ \t]*["']?([a-z0-9-]+)["']?[ \t]*$/m)?.[1] !==
        slug ||
      !/^description:\s*\S/m.test(frontmatter)
    )
      throw new Error("Skill metadata does not match the listing.");
    return {
      slug,
      files,
      digest,
      safetyNotes: normalizeNotes(
        Array.isArray(detail.safetyNotes)
          ? detail.safetyNotes
          : entry.safetyNotes,
      ),
      privacyNotes: normalizeNotes(
        Array.isArray(detail.privacyNotes)
          ? detail.privacyNotes
          : entry.privacyNotes,
      ),
    };
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}

export type PreparedSkill = Awaited<ReturnType<typeof prepareSkill>>;

export async function installSkill(
  root: string,
  { slug, files }: PreparedSkill,
) {
  const names = checkedSkillFiles(
    [...files.keys()].map((n) => slug + "/" + n),
    slug,
  );
  const folder = path.join(root, slug);
  await mkdir(root, { recursive: true, mode: 0o700 });
  try {
    await mkdir(folder, { mode: 0o700 });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EEXIST")
      throw new Error(`Already exists at ${folder}. No files were replaced.`);
    throw error;
  }
  const created: string[] = [];
  const refs = path.join(folder, "references");
  let madeRefs = false;
  try {
    if (names.length > 1) {
      await mkdir(refs, { mode: 0o700 });
      madeRefs = true;
    }
    // Publish the entry point last so the app never sees missing references.
    for (const name of [...names.filter((n) => n !== "SKILL.md"), "SKILL.md"]) {
      const destination = path.join(folder, name);
      await writeFile(destination, files.get(name)!, {
        flag: "wx",
        mode: 0o600,
      });
      created.push(destination);
    }
    return folder;
  } catch (error) {
    for (const file of created) await unlink(file).catch(() => {});
    if (madeRefs) await rmdir(refs).catch(() => {});
    await rmdir(folder).catch(() => {});
    throw error;
  }
}
