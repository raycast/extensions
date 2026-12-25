import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { type Status, status, waitingFirst } from "./status.ts";

const executable = "/Applications/Rex.app/Contents/Helpers/Rex Server.rex/Contents/MacOS/rex";
export const execute = promisify(execFile);

export type Agent = Status & {
  name: string;
  sessionId: string;
  session: string;
  windowId: string;
  blockId: string;
  block: string;
  pid: number;
};

type Row = Record<string, unknown>;

class TargetGone extends Error {}
class RexUnavailable extends Error {}

function invalid(): never {
  throw new Error("Invalid response from Rex.");
}

function row(value: unknown): Row {
  if (!value || typeof value !== "object" || Array.isArray(value)) invalid();
  return value as Row;
}

export function rows(value: unknown): Row[] {
  return Array.isArray(value) ? value.map(row) : invalid();
}

function id(value: unknown): string {
  return typeof value === "string" && value.length > 0 ? value : invalid();
}

function label(value: unknown, fallback: string) {
  return typeof value === "string" && value.trim() ? value : fallback.slice(0, 8);
}

export function invoke(run: typeof execute, ...args: string[]) {
  return runRex(run, args);
}

async function runRex(run: typeof execute, args: string[], signal?: AbortSignal) {
  signal?.throwIfAborted();
  const env = { ...process.env };
  delete env.REX_SERVER;
  delete env.REX_SESSION;
  delete env.REX_BLOCK;
  delete env.REX_CLIENT;
  try {
    const { stdout } = await run(executable, ["--autostart=false", ...args], { env, timeout: 5000, signal });
    return stdout;
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      throw new Error("Rex CLI not found. Install Rex in Applications.");
    }
    if (error instanceof Error && "killed" in error && error.killed) throw new RexUnavailable("Rex timed out.");
    if (error instanceof Error && "code" in error && error.code === 3) throw new TargetGone("Rex target disappeared.");
    if (error instanceof Error && "code" in error)
      throw new RexUnavailable("Could not connect to Rex. Check that Rex is running.");
    throw error;
  }
}

export async function query(run: typeof execute, ...args: string[]) {
  return parseResponse(await invoke(run, ...args));
}

function parseResponse(output: string) {
  try {
    return row(JSON.parse(output));
  } catch {
    invalid();
  }
}

const names = new Map([
  ["codex", "Codex"],
  ["claude", "Claude Code"],
  ["pi", "Pi"],
]);

async function readAgent(call: (method: string) => Promise<Row>) {
  const process = await call("process");
  if (process.last_exit || process.foreground === null) return;
  const foreground = row(process.foreground);
  const bin = id(foreground.name);
  const name = names.get(bin);
  if (!name && bin !== "node") return;
  const pid = foreground.pid;
  if (typeof pid !== "number" || !Number.isSafeInteger(pid) || pid <= 0) invalid();
  let records: Row[];
  try {
    records = rows((await call("program_status")).records);
  } catch (error) {
    if (error instanceof RexUnavailable && name) return { name, pid, state: "unavailable" as const };
    throw error;
  }
  if (
    !name &&
    !records.some(({ app, owner }) => app === "pi" && owner && row(owner).name === "node" && row(owner).pid === pid)
  )
    return;
  const agent = name ?? "Pi";
  return { name: agent, pid, ...status(records, pid, agent) };
}

async function mapLimited<T, R>(items: T[], read: (item: T) => Promise<R>) {
  const pending = items.entries();
  const results: R[] = [];
  async function worker() {
    for (const [index, item] of pending) results[index] = await read(item);
  }
  await Promise.all(Array.from({ length: Math.min(4, items.length) }, worker));
  return results;
}

async function collectAgents(run: typeof execute, signal: AbortSignal, target?: Agent) {
  const rex = async (...args: string[]) => parseResponse(await runRex(run, args, signal));
  const [identity, listing] = await Promise.all([rex("whoami", "--json"), rex("ls", "--json", "--short=false")]);
  const host = id(identity.host_id);
  const sessions = rows(listing.sessions);
  const groups = await mapLimited(sessions, async (session) => {
    const sessionId = id(session.session_id);
    if (target && target.sessionId !== sessionId) return [];
    let blocks: Row[];
    try {
      blocks = rows((await rex("block", "ls", "-s", sessionId, "--short=false", "--json")).blocks);
    } catch (error) {
      if (error instanceof TargetGone) return [];
      throw error;
    }
    return blocks
      .filter((block) => block.flavor === "com.superlogical.terminal.shell" && id(block.host_id) === host)
      .map((block) => ({ sessionId, session: label(session.label, sessionId), block, blockId: id(block.block_id) }))
      .filter(({ blockId }) => !target || target.blockId === blockId);
  });
  const agents = await mapLimited(groups.flat(), async ({ sessionId, session, block, blockId }) => {
    const call = (method: string) => rex("block", "call", "-s", sessionId, "-b", blockId, method);
    const agent = await readAgent(call).catch((error) => {
      if (error instanceof TargetGone) return;
      throw error;
    });
    if (!agent) return;
    return {
      ...agent,
      sessionId,
      session,
      windowId: id(block.window_id),
      blockId,
      block: label(block.label, blockId),
    };
  });
  return agents.filter((agent) => agent !== undefined).sort(waitingFirst);
}

export async function listAgents(run = execute, target?: Agent): Promise<Agent[]> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new RexUnavailable("Rex refresh timed out.")), 20_000);
  });
  try {
    return await Promise.race([collectAgents(run, controller.signal, target), timeout]);
  } finally {
    clearTimeout(timer);
    controller.abort();
  }
}
