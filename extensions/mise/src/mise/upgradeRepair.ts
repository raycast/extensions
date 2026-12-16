import { randomUUID } from "node:crypto";
import { lstat, mkdtemp, readFile, rename, rm, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { parse, stringify } from "smol-toml";
import { miseCommandLine } from "../terminal/script";
import { isRecord, isStringArray, miseJson, MiseOutputError, runMise } from "./exec";
import type { MiseLocation } from "./locate";
import { failureMessage, type MiseOperation } from "./operations";

export type UpgradeIssue = { name: string; version: string; previous?: string; proposed?: string };
export type Repair = {
  title: string;
  message: string;
  action: string;
  apply: () => Promise<MiseOperation>;
};

export async function missingInstalls(location: MiseLocation, global = true) {
  return miseJson(location, ["ls", ...(global ? ["--global"] : []), "--offline", "--missing"], (raw) => {
    if (!isRecord(raw))
      throw new MiseOutputError("mise ls --missing: expected an object keyed by tool", JSON.stringify(raw));
    return Object.entries(raw).flatMap(([name, entries]) => {
      if (!name.trim() || !Array.isArray(entries) || !entries.length)
        throw new MiseOutputError(`mise ls --missing: expected versions for ${name}`, JSON.stringify(entries));
      return entries.map((entry) => {
        if (!isRecord(entry) || entry.installed !== false || typeof entry.version !== "string" || !entry.version.trim())
          throw new MiseOutputError(`mise ls --missing: malformed version for ${name}`, JSON.stringify(entry));
        const source = entry.source;
        if (
          source !== undefined &&
          (!isRecord(source) || (source.path !== undefined && (typeof source.path !== "string" || !source.path.trim())))
        )
          throw new MiseOutputError(`mise ls --missing: malformed source for ${name}`, JSON.stringify(source));
        return { name, version: entry.version, source: source?.path };
      });
    });
  });
}

async function checkedLock(location: MiseLocation, name: string) {
  return miseJson(location, ["lock", "--global", "--check", "--", name], (rows) => {
    if (
      !Array.isArray(rows) ||
      !rows.length ||
      !rows.every(
        (row) =>
          isRecord(row) &&
          row.tool === name &&
          typeof row.version === "string" &&
          row.version === rows[0].version &&
          typeof row.lockfile === "string" &&
          row.lockfile === rows[0].lockfile,
      )
    ) {
      throw new Error("Expected one locked global version for this tool.");
    }
    const file: string = rows[0].lockfile;
    const path = file.startsWith("~/") ? join(homedir(), file.slice(2)) : file;
    return { path, version: String(rows[0].version) };
  });
}

function lockedTool(text: string, name: string) {
  const doc = parse(text);
  const entries = isRecord(doc.tools) ? doc.tools[name] : undefined;
  if (!Array.isArray(entries) || entries.length !== 1 || !isRecord(entries[0]))
    throw new Error("Expected a single tool entry.");
  const entry = entries[0];
  const platforms = Object.keys(entry).filter((key) => key.startsWith("platforms."));
  return { doc, entry, platforms };
}

async function pinnedSigner(location: MiseLocation, project: string) {
  return miseJson(location, ["packslip", "pins"], (raw) => {
    const pin = isRecord(raw) ? raw[project] : undefined;
    if (
      !isRecord(pin) ||
      pin.scheme !== "sigstore-oidc" ||
      typeof pin.signer !== "string" ||
      !isRecord(pin.forge) ||
      pin.forge.project !== project ||
      typeof pin.forge.repository_id !== "string"
    ) {
      throw new Error("No matching Packslip signer and repository ID on this Mac.");
    }
    return { signer: `${pin.scheme}:${pin.signer}`, repository: pin.forge.repository_id };
  });
}

// Only mise generates signatures, URLs and checksums. The original stays intact until
// the replacement has passed both mise's check and the checks against the reviewed pin.
async function generateLock(location: MiseLocation, name: string, format: number, platforms: string[]) {
  const dir = await mkdtemp(join(tmpdir(), "raycast-mise-"));
  try {
    await writeFile(join(dir, "mise.toml"), stringify({ settings: { lockfile: true }, tools: { [name]: "latest" } }));
    await writeFile(join(dir, "mise.lock"), stringify({ lockfile_version: format }));
    const isolated = {
      ...location,
      env: { ...location.env, MISE_CONFIG_DIR: join(dir, "config"), MISE_CEILING_PATHS: dirname(dir) },
    };
    for (const flags of [["--platform", platforms.join(",")], ["--check"]]) {
      const result = await runMise(isolated, ["-C", dir, "lock", ...flags, "--", name]);
      if (result.code !== 0) throw new Error(failureMessage(result.stderr) || "Could not regenerate the lockfile.");
    }
    return await readFile(join(dir, "mise.lock"), "utf8");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

export async function reviewUpgrade(
  location: MiseLocation,
  issue: UpgradeIssue,
  retry: MiseOperation,
): Promise<Repair> {
  const { name, version } = issue;
  const { path, version: locked } = await checkedLock(location, name);
  if (locked === version && !issue.previous) {
    // install lacks --global. Check the request from its actual working directory
    // too, in case a home config or environment variable overrides the tool.
    const missing = async () => {
      const [global, home] = await Promise.all([missingInstalls(location), missingInstalls(location, false)]);
      const requests = global.filter((tool) => tool.name === name);
      return (
        requests.length === 1 &&
        requests[0].version === version &&
        typeof requests[0].source === "string" &&
        isDeepStrictEqual(
          requests,
          home.filter((tool) => tool.name === name),
        )
      );
    };
    if (!(await missing())) throw new Error("No matching missing install in both the global and home configurations.");
    return {
      title: `Install ${name}@${version}?`,
      message: `The environment selected by ${path} is missing. Install the locked version without updating the lockfile?`,
      action: "Install Locked Version",
      apply: async () => {
        if (!isDeepStrictEqual(await checkedLock(location, name), { path, version }) || !(await missing()))
          throw new Error("The requested version changed. Refresh the list.");
        return {
          args: ["install", "--locked", "--", name],
          title: `Installing ${name}…`,
          successTitle: `${name} installed`,
          failureTitle: `Installing ${name} failed`,
        };
      },
    };
  }
  if (
    !/^[a-zA-Z0-9][\w-]*$/.test(name) ||
    !/^mise(?:\.local)?\.lock$/.test(basename(path)) ||
    !(await lstat(path)).isFile()
  ) {
    throw new Error("Only regular global mise lockfiles with simple tool names can be repaired.");
  }
  const globalDir =
    location.env.MISE_CONFIG_DIR ?? join(location.env.XDG_CONFIG_HOME ?? join(homedir(), ".config"), "mise");
  if (dirname(path) !== globalDir) throw new Error("Review this custom lockfile manually.");
  const original = await readFile(path, "utf8");
  const { doc, entry, platforms } = lockedTool(original, name);
  const project =
    typeof entry.backend === "string" && entry.backend.startsWith("packslip:") ? entry.backend.slice(9) : undefined;
  const format = doc.lockfile_version;
  if (
    !project ||
    !platforms.length ||
    typeof format !== "number" ||
    entry.version !== locked ||
    !isDeepStrictEqual(entry.specifiers, ["latest"])
  ) {
    throw new Error("No single Packslip latest request to repair.");
  }
  const config = join(
    dirname(path),
    basename(path)
      .replace(/^mise/, "config")
      .replace(/\.lock$/, ".toml"),
  );
  const configText = await readFile(config, "utf8");
  const requests = parse(configText).tools;
  if (!isRecord(requests) || requests[name] !== "latest") throw new Error("Review the custom tool settings manually.");
  const pin = await pinnedSigner(location, project);
  const first = entry[platforms[0]];
  const previous = isRecord(first) ? first.signer : undefined;
  if (
    typeof previous !== "string" ||
    previous === pin.signer ||
    (issue.previous && (previous !== issue.previous || pin.signer !== issue.proposed))
  ) {
    throw new Error("The reported change does not match the lockfile and this Mac’s signer pin.");
  }
  function verifyPlatforms(tool: Record<string, unknown>, signer: string) {
    for (const key of platforms) {
      const row = tool[key];
      if (
        !isRecord(row) ||
        row.signer !== signer ||
        !isRecord(row.repository_ids) ||
        row.repository_ids.repository !== pin.repository ||
        !row.url ||
        !row.checksum
      )
        throw new Error(`Could not verify ${key} against the signer and repository ID.`);
    }
  }
  verifyPlatforms(entry, previous);
  const backup = `${path}.raycast-${Date.now()}.bak`;
  const command = miseCommandLine({ path: "mise" }, retry);
  return {
    title: `Review signer change for ${name}@${version}`,
    message: [
      `Lockfile signer in ${path}\n${previous}`,
      `Different signer pinned on this Mac\n${pin.signer}`,
      `Check this change with the publisher before continuing. Raycast will save a .bak copy beside the lockfile, replace only ${name}, then run ${command}.`,
    ].join("\n\n"),
    action: "Back Up, Repair and Retry",
    apply: async () => {
      if (!isDeepStrictEqual(await pinnedSigner(location, project), pin))
        throw new Error("The pin changed. Review again.");
      const targets = platforms.map((key) => key.slice("platforms.".length));
      if (isStringArray(entry.unsupported_platforms)) targets.push(...entry.unsupported_platforms);
      const generated = await generateLock(location, name, format, targets);
      const fresh = lockedTool(generated, name);
      verifyPlatforms(fresh.entry, pin.signer);
      if (
        fresh.entry.version !== version ||
        fresh.entry.backend !== entry.backend ||
        fresh.doc.lockfile_version !== format ||
        !isDeepStrictEqual(fresh.entry.specifiers, entry.specifiers) ||
        fresh.platforms.length !== platforms.length ||
        !isDeepStrictEqual(entry.unsupported_platforms, fresh.entry.unsupported_platforms)
      )
        throw new Error("The release or platform list changed. Review the update again.");
      const updated = replaceEntry(original, generated, name, doc, fresh.entry);
      await saveLock(path, original, updated, backup, async () => {
        if (
          !isDeepStrictEqual(await pinnedSigner(location, project), pin) ||
          (await readFile(config, "utf8")) !== configText
        )
          throw new Error("The pin or config changed. Review again.");
      });
      return retry;
    },
  };
}

function replaceEntry(
  original: string,
  generated: string,
  name: string,
  doc: ReturnType<typeof lockedTool>["doc"],
  entry: ReturnType<typeof lockedTool>["entry"],
) {
  const header = `[[tools.${name}]]`;
  const start = original.indexOf(header);
  const end = original.indexOf("\n[[tools.", start + header.length);
  if (start < 0 || !generated.includes(header)) throw new Error("Unknown lockfile layout.");
  const updated =
    original.slice(0, start) +
    generated.slice(generated.indexOf(header)).trimEnd() +
    "\n" +
    (end < 0 ? "" : original.slice(end));
  if (!isRecord(doc.tools)) throw new Error("Missing tool table.");
  doc.tools[name] = [entry];
  if (!isDeepStrictEqual(parse(updated), doc)) throw new Error("Repair would change other lockfile entries.");

  return updated;
}

async function saveLock(path: string, original: string, updated: string, backup: string, recheck: () => Promise<void>) {
  const temp = `${path}.${randomUUID()}.tmp`;
  await writeFile(temp, updated, { mode: 0o600, flag: "wx" });
  try {
    await recheck();
    if (!(await lstat(path)).isFile() || (await readFile(path, "utf8")) !== original)
      throw new Error("The lockfile changed. Review again.");
    await writeFile(backup, original, { mode: 0o600, flag: "wx" });
    await rename(temp, path);
  } finally {
    await rm(temp, { force: true });
  }
}
