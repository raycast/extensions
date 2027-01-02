import { execFile } from "node:child_process";
import { basename } from "node:path";
import {
  PS_COLUMNS,
  parseHerdrClientTtys,
  parseHerdrClients,
  parseHerdrLocalClients,
  parseHerdrRemoteClientTtys,
  type HerdrClient,
  type HerdrLocalClient,
} from "./terminal-focus";

type Capture = (path: string, args: string[], timeout: number) => Promise<string>;

function execCapture(path: string, args: string[], timeout: number): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(path, args, { timeout, encoding: "utf8" }, (error, stdout) =>
      error ? reject(error) : resolve(stdout.trim()),
    );
  });
}

function isNoProcessMatch(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === 1;
}

// pgrep exits 1 when nothing matches, which is a confirmed empty result;
// any other failure, or output without pids, means the lookup is unavailable.
async function herdrPids(binary: string, timeout: number, capture: Capture): Promise<string[] | undefined> {
  let output: string;
  try {
    output = await capture("/usr/bin/pgrep", ["-x", basename(binary)], timeout);
  } catch (error) {
    return isNoProcessMatch(error) ? [] : undefined;
  }
  const pids = output.split(/\s+/).filter((pid) => /^\d+$/.test(pid));
  return pids.length > 0 ? pids : undefined;
}

async function listProcesses(pids: string[], timeout: number, capture: Capture) {
  try {
    return await capture("/bin/ps", ["-p", pids.join(","), "-o", PS_COLUMNS], timeout);
  } catch {
    return undefined;
  }
}

export async function lookupHerdrClientTtys(
  binary: string,
  sessionName: string,
  timeout: number,
  capture: Capture = execCapture,
): Promise<string[] | undefined> {
  const pids = await herdrPids(binary, timeout, capture);
  if (pids === undefined) return undefined;
  if (pids.length === 0) return [];
  const output = await listProcesses(pids, timeout, capture);
  return output === undefined ? undefined : parseHerdrClientTtys(output, binary, sessionName);
}

/** Clients of `sessionName` as pid and tty pairs, for the detach path. */
export async function lookupHerdrClients(
  binary: string,
  sessionName: string,
  timeout: number,
  capture: Capture = execCapture,
): Promise<HerdrClient[] | undefined> {
  const pids = await herdrPids(binary, timeout, capture);
  if (pids === undefined) return undefined;
  if (pids.length === 0) return [];
  const output = await listProcesses(pids, timeout, capture);
  return output === undefined ? undefined : parseHerdrClients(output, binary, sessionName);
}

/** Every local multi-machine TUI client, including named-session clients. */
export async function lookupHerdrLocalClients(
  binary: string,
  timeout: number,
  capture: Capture = execCapture,
): Promise<HerdrLocalClient[] | undefined> {
  const pids = await herdrPids(binary, timeout, capture);
  if (pids === undefined) return undefined;
  if (pids.length === 0) return [];
  const output = await listProcesses(pids, timeout, capture);
  return output === undefined ? undefined : parseHerdrLocalClients(output, binary);
}

/** TTYs of clients attached to one remote saved-machine target and session. */
export async function lookupHerdrRemoteClientTtys(
  binary: string,
  target: string,
  session: string,
  timeout: number,
  capture: Capture = execCapture,
): Promise<string[] | undefined> {
  const pids = await herdrPids(binary, timeout, capture);
  if (pids === undefined) return undefined;
  if (pids.length === 0) return [];
  const output = await listProcesses(pids, timeout, capture);
  return output === undefined ? undefined : parseHerdrRemoteClientTtys(output, binary, target, session);
}
