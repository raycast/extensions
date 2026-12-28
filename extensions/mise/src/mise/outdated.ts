import { isRecord, miseJson, MiseOutputError } from "./exec";
import { listInstalled } from "./installed";
import type { MiseLocation } from "./locate";

export type OutdatedVersion = {
  name: string;
  requested: string;
  // mise reports current as null when the requested version is not installed.
  current?: string;
  latest: string;
  releaseUrl?: string;
  sourcePath?: string;
};

// An entry whose shape this extension does not recognise. It stays listed so the count stays
// true and Upgrade, which needs only the name, still works.
export type MalformedOutdated = { name: string; malformed: true };

export type OutdatedTool = (OutdatedVersion | MalformedOutdated) & { inactive?: boolean };

// mise names a tool it couldn't check by its full backend and installed version, so `name` is
// `asdf:unreachable` where the JSON key for the same tool would be `unreachable`.
export type UncheckedTool = { name: string; version: string; inactive?: true };

// `replacement` is the tool the reason says to use instead, when it names one.
export type DeprecatedTool = { name: string; reason: string; replacement?: string };

// `deprecated` is missing from a result cached by a release that didn't read it.
export type OutdatedResult = { tools: OutdatedTool[]; unchecked: UncheckedTool[]; deprecated?: DeprecatedTool[] };

export function parseOutdated(raw: unknown, stderr = ""): OutdatedResult {
  return { tools: parseOutdatedTools(raw), unchecked: parseUnchecked(stderr), deprecated: parseDeprecated(stderr) };
}

// Since 2026.12.4 (jdx/mise#16539) the JSON also lists the skills `[skills]` declares, keyed
// `skill:<name>` (or `skill:<name>:global`). They aren't tools: `upgrade skill:<name>` fails.
// Since 2026.12.17 (jdx/mise#17410) it lists versioned `[bootstrap.plugins]` as `plugin:<name>`
// the same way; a plain `mise upgrade` moves them, not `upgrade <name>`.
const NOT_TOOL_KEYS = ["skill:", "plugin:"];

function parseOutdatedTools(raw: unknown): OutdatedTool[] {
  if (!isRecord(raw)) {
    throw new MiseOutputError("mise outdated: expected an object keyed by tool", JSON.stringify(raw));
  }
  const tools = Object.entries(raw).filter(([name]) => !NOT_TOOL_KEYS.some((key) => name.startsWith(key)));
  return tools.map(([name, entry]): OutdatedTool => {
    if (
      !isRecord(entry) ||
      typeof entry.requested !== "string" ||
      (entry.current !== null && typeof entry.current !== "string") ||
      typeof entry.latest !== "string" ||
      !isRecord(entry.source)
    ) {
      console.error(`mise outdated: ${name} is malformed`, JSON.stringify(entry));
      return { name, malformed: true };
    }
    const tool: OutdatedVersion = { name, requested: entry.requested, latest: entry.latest };
    if (typeof entry.current === "string") tool.current = entry.current;
    if (typeof entry.release_url === "string") tool.releaseUrl = entry.release_url;
    if (typeof entry.source.path === "string") tool.sourcePath = entry.source.path;
    return tool;
  });
}

export function outdatedVersions(tool: OutdatedTool): string {
  if ("malformed" in tool) return "unreadable mise outdated entry";
  return `${tool.current ?? "not installed"} → ${tool.latest}`;
}

// Since 2026.10.24 (jdx/mise#15171) mise leaves a tool whose latest-version lookup failed out of the
// JSON, exactly as if it were current, and names it only in this warning:
//   mise WARN  Could not check 2 tools for updates: asdf:unreachable@1.0.0, asdf:broken@1.0.0
// Older mise prints no warning, so nothing is unchecked.
const UNCHECKED_WARNING = /Could not check \d+ tools? for updates: (.+)$/gm;

export function parseUnchecked(stderr: string): UncheckedTool[] {
  return [...stderr.matchAll(UNCHECKED_WARNING)].flatMap((match) =>
    match[1]
      .trim()
      .split(", ")
      .map((entry) => {
        // The last @ starts the version, so a scoped package such as npm:@scope/pkg keeps its name.
        const at = entry.lastIndexOf("@");
        return at > 0 ? { name: entry.slice(0, at), version: entry.slice(at + 1) } : { name: entry, version: "" };
      }),
  );
}

// Since 2026.12.9 (jdx/mise#16821) mise warns about each configured tool its registry marks
// deprecated, whether or not it is outdated:
//   mise WARN  localstack is deprecated: the LocalStack CLI has been superseded by lstk. Run `mise use lstk` instead.
// Its warnings about config keys and flags read differently:
//   mise WARN  deprecated [config.env_file]: `env_file` in ~/.config/mise/config.toml is deprecated. Use `env._.file` instead.
// The `verbose` setting or a debug `log_level` drops the leading `mise`; trace also adds the source file and line.
const DEPRECATED_WARNING = /WARN\s.*?(\S+) is deprecated: (.+)$/gm;
const REPLACEMENT = /`mise use (\w[\w@:/.-]*)`/;

export function parseDeprecated(stderr: string): DeprecatedTool[] {
  return [...stderr.matchAll(DEPRECATED_WARNING)].map(([, name, reason]) => {
    const replacement = REPLACEMENT.exec(reason)?.[1];
    return replacement ? { name, reason, replacement } : { name, reason };
  });
}

// `global` checks only the global and system config. mise added --global in this release and rejects
// it alongside --inactive, which reaches past the config to whatever is installed.
export const GLOBAL_FLAG_SINCE = "2026.10.7";
// outdated and upgrade take --inactive since this release (jdx/mise#9640).
export const INACTIVE_FLAG_SINCE = "2026.5.5";

export type OutdatedOptions = { bump?: boolean; inactive?: boolean; global?: boolean };

// --inactive emits one row per old install, but JSON has only one key per tool. An old
// install can overwrite the configured version, even when the target is already installed.
export async function listInactiveUpdates(location: MiseLocation): Promise<OutdatedResult> {
  const installed = await listInstalled(location);
  const inactive = new Map(
    installed.filter((tool) => !tool.versions.some((v) => v.active)).map((tool) => [tool.name, tool.versions]),
  );
  if (!inactive.size) return { tools: [], unchecked: [] };
  // Inactive tools have no configured range to bump. --bump also makes mise try
  // to rewrite install directory suffixes like ~uv~<hash> as version numbers.
  const result = await miseJson(location, ["outdated", "--inactive", "--", ...inactive.keys()], parseOutdated);
  const tools: OutdatedTool[] = [];
  for (const tool of result.tools) {
    const versions = inactive.get(tool.name);
    if (!versions) continue;
    if ("malformed" in tool) {
      tools.push({ ...tool, inactive: true });
      continue;
    }
    if (versions.some((v) => v.version === tool.latest)) continue;
    const install = versions.find((v) => v.installPath.endsWith(`/${tool.current}`));
    const current = install?.version ?? tool.current;
    tools.push({ ...tool, current, requested: current ?? tool.requested, inactive: true });
  }
  return { tools, unchecked: result.unchecked.map((tool) => ({ ...tool, inactive: true as const })) };
}

export async function listOutdated(location: MiseLocation, options: OutdatedOptions = {}): Promise<OutdatedResult> {
  const flags = [...(options.global ? ["--global"] : []), ...(options.bump ? ["--bump"] : [])];
  const configured = miseJson(location, ["outdated", ...flags], parseOutdated);
  if (!options.inactive) return configured;
  const [active, inactive] = await Promise.all([configured, listInactiveUpdates(location)]);
  const names = new Set(active.tools.map((tool) => tool.name));
  return {
    tools: [...active.tools, ...inactive.tools.filter((tool) => !names.has(tool.name))],
    unchecked: [...active.unchecked, ...inactive.unchecked],
    // mise warns only about tools the config requests, so the inactive call can only repeat these.
    deprecated: active.deprecated,
  };
}

// useCachedPromise can hand back a value cached by an earlier release, which stored a bare OutdatedTool[].
export function currentOutdated(cached: unknown): OutdatedResult | undefined {
  return isRecord(cached) && Array.isArray(cached.tools) && Array.isArray(cached.unchecked)
    ? (cached as OutdatedResult)
    : undefined;
}

export function outdatedSubtitle({ tools, unchecked }: OutdatedResult): string {
  if (unchecked.length === 0) return tools.length === 0 ? "All up to date" : `${tools.length} outdated`;
  const notChecked = `${unchecked.length} unchecked`;
  return tools.length === 0 ? notChecked : `${tools.length} outdated, ${notChecked}`;
}
