import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { VmtError } from "./errors";

const run = promisify(execFile);

/**
 * The oldest vmt this extension runs against: 0.6.0 introduced `transcribe
 * --overwrite`, which Transcribe Again needs.
 */
export const MIN_VMT_VERSION = "0.6.0";

/** Runs vmt with `args` and resolves to its stdout, or to undefined when it fails. */
export type Probe = (args: string[]) => Promise<string | undefined>;

/** probeBinary runs the vmt at `bin`; a vmt that predates --version fails on it as an unknown flag. */
export function probeBinary(bin: string): Probe {
  return async (args) => {
    try {
      const { stdout } = await run(bin, args, { timeout: 10_000 });
      return stdout;
    } catch {
      return undefined;
    }
  };
}

type Version = [major: number, minor: number, patch: number];

const MIN: Version = [0, 6, 0];

const UPGRADE = `This extension needs vmt ${MIN_VMT_VERSION} or later. Run \`brew upgrade vmt\`, then try again.`;

function parseVersion(output: string): Version | undefined {
  const match = /^vmt version v?(\d+)\.(\d+)\.(\d+)(?:[-+]\S*)?$/.exec(output.trim());
  return match ? [Number(match[1]), Number(match[2]), Number(match[3])] : undefined;
}

function isOlder(version: Version, than: Version): boolean {
  const differs = version.findIndex((part, i) => part !== than[i]);
  return differs !== -1 && version[differs] < than[differs];
}

/**
 * checkVmt refuses a vmt older than MIN_VMT_VERSION. Releases after 0.6.0
 * report their version; for a binary that does not (0.6.0 and older, or a
 * development build), the --overwrite flag 0.6.0 added stands in for it.
 */
export async function checkVmt(probe: Probe): Promise<VmtError | undefined> {
  const reported = await probe(["--version"]);
  const version = reported === undefined ? undefined : parseVersion(reported);
  if (version) {
    return isOlder(version, MIN) ? new VmtError(`vmt ${version.join(".")} is too old`, UPGRADE) : undefined;
  }

  const help = await probe(["transcribe", "--help"]);
  if (help !== undefined && /^\s*--overwrite\b/m.test(help)) {
    return undefined;
  }
  return new VmtError("vmt is too old", UPGRADE);
}
