import { execFile } from "child_process";
import { homedir } from "os";
import { join } from "path";
import { promisify } from "util";

export interface Status {
  online: boolean;
  lastSeen?: Date;
}

/** Per-user install, all-users install, then Homebrew on Apple silicon and Intel. */
const JUMP_CLI_PATHS = [
  join(homedir(), ".jump-cli/bin/jump-cli"),
  "/opt/jump-cli/bin/jump-cli",
  "/opt/homebrew/bin/jump-cli",
  "/usr/local/bin/jump-cli",
];

export const SIGN_IN_COMMAND = "jump-cli auth viewer login";

export class SignedOutError extends Error {}

/**
 * Online status by Jump's device id, which .jump files call NeuronId.
 * Returns undefined without Jump CLI, which is optional. Takes a second or more, up to about five.
 * Only call it when a saved computer has a device id: an empty answer is then suspect.
 */
export async function loadStatuses(): Promise<Record<string, Status> | undefined> {
  for (const cli of JUMP_CLI_PATHS) {
    try {
      const statuses = await readStatuses(cli);
      // Jump CLI occasionally gives up before the list arrives and reports no devices.
      return Object.keys(statuses).length > 0 ? statuses : await readStatuses(cli);
    } catch (error) {
      const { code, stderr } = error as { code?: unknown; stderr?: string };
      if (code === "ENOENT") continue;
      if (/not signed in/i.test(stderr ?? "")) throw new SignedOutError("Not signed in to Jump CLI", { cause: error });
      // Jump CLI can follow the error with a page of help.
      const message = stderr?.trim().split("\n")[0];
      throw new Error(message || "Run jump-cli viewer status in a terminal for details", { cause: error });
    }
  }
  return undefined;
}

async function readStatuses(cli: string): Promise<Record<string, Status>> {
  const { stdout } = await promisify(execFile)(cli, ["viewer", "status", "--json"], { timeout: 15_000 });
  const devices: { id: string; online: boolean; lastSeen?: string }[] = JSON.parse(stdout) ?? [];
  return Object.fromEntries(
    devices.map(({ id, online, lastSeen }) => {
      const date = lastSeen ? new Date(lastSeen) : undefined;
      return [id, { online, lastSeen: date && !isNaN(date.getTime()) ? date : undefined }];
    }),
  );
}
