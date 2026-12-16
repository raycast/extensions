// Sending the queue: every capture still in LocalStorage goes to todopia's create_tasks, oldest first, under the
// lease, and leaves the queue only once todopia has answered that it took it (spec "No lost captures").

import { Auth, AuthError } from "./auth";
import { Capture, createArgs } from "./capture";
import { callTool, Fetch, HttpError, mayHaveArrived, ToolResult } from "./mcp";
import { Queue } from "./queue";

/** Why a run stopped before the queue was empty. Every one keeps the captures it did not send. */
export type Stop =
  /** No network, or todopia did not answer (a timeout, a 5xx). */
  | "offline"
  /** todopia was reachable but asked to wait (a rate limit, its own passing failure). */
  | "later"
  /** No usable sign-in, and this run may not open one (or the person closed it). */
  | "signin"
  /** Connected with view-only access: a new sign-in with "Allow changes" on is needed. */
  | "view-only"
  /** The account's changes are paused (the trial ended): todopia takes them once its plan is active. */
  | "paused"
  /** Another run is sending. */
  | "busy";

export interface Report {
  /** The captures todopia has (sent now, or found to have arrived from an earlier send). */
  added: Capture[];
  /** The captures todopia refused for good, removed from the queue after onRefused kept them. */
  refused: { capture: Capture; reason: string }[];
  /** Set when captures are left in the queue. */
  stop?: Stop;
  /** The words for stop, when todopia gave some (a refusal's message). */
  detail?: string;
}

export interface Deps {
  queue: Queue;
  auth: Auth;
  fetch: Fetch;
  server: string;
  now: () => number;
  /** A run's random id, its lease's owner. */
  owner: string;
  /**
   * interactive: an add or a Send Now, which may open a sign-in and act on a capture todopia refuses for good
   * (onRefused copies it to the clipboard). The quiet run when Quick Add opens does neither: it leaves such a capture
   * queued for the next interactive one.
   */
  interactive: boolean;
  /** Keeps a refused capture where the person finds it (the clipboard) before it leaves the queue. */
  onRefused: (c: Capture, reason: string) => Promise<void>;
}

/** How far before a capture's first send a task with its title still counts as that send having arrived. */
export const SKEW_MS = 5 * 60_000;

/** The tool's own words for the refusals that are not about the capture (assistants/tools, errors.go, write.go). */
const VIEW_ONLY = /view-only access/i;
const PAUSED = /changes are paused/i;
const LATER = /something went wrong in todopia|too many requests/i;

class Stopped extends Error {
  constructor(
    readonly stop: Stop,
    readonly detail?: string,
  ) {
    super(stop);
  }
}

/** send sends the queue. It never throws for todopia or the network: what it could not send stays queued. */
export async function send(d: Deps): Promise<Report> {
  const report: Report = { added: [], refused: [] };
  if (!(await d.queue.acquire(d.owner, d.now()))) return { ...report, stop: "busy" };
  try {
    const captures = await d.queue.list();
    if (captures.length === 0) return report;
    const s = new Sender(d);
    for (const c of captures) {
      if (!(await d.queue.renew(d.owner, d.now()))) throw new Stopped("busy");
      await s.one(c, report);
    }
  } catch (e) {
    if (!(e instanceof Stopped)) throw e;
    report.stop = e.stop;
    if (e.detail) report.detail = e.detail;
  } finally {
    await d.queue.release(d.owner);
  }
  return report;
}

class Sender {
  private token?: string;

  constructor(private readonly d: Deps) {}

  async one(c: Capture, report: Report): Promise<void> {
    const d = this.d;
    if (c.sentAt !== undefined && (await this.arrived(c))) {
      await d.queue.remove(c.id);
      report.added.push(c);
      return;
    }
    const marked = c.sentAt !== undefined;
    if (!marked) await d.queue.put({ ...c, sentAt: d.now() }); // write-ahead: a crash mid-send leaves it marked
    let r: ToolResult;
    try {
      r = await this.call("create_tasks", createArgs(c));
    } catch (e) {
      // Nothing arrived when the run stopped before the tool ran (no sign-in) or the send never left this Mac.
      const sent = !(e instanceof Stopped) && mayHaveArrived(e);
      if (!marked && !sent) await d.queue.put(c);
      throw e instanceof Stopped ? e : new Stopped(stopFor(e));
    }
    if (r.kind === "refused") {
      const stop = VIEW_ONLY.test(r.message)
        ? "view-only"
        : PAUSED.test(r.message)
          ? "paused"
          : LATER.test(r.message)
            ? "later"
            : undefined;
      // An answer: nothing arrived, whatever earlier sends did (arrived() checked them first).
      await d.queue.put(withoutMark(c));
      if (stop) throw new Stopped(stop, r.message);
      await this.refuse(c, r.message, report);
      return;
    }
    const out = r.value as { done?: unknown[]; failed?: { reason?: string }[] } | null;
    if ((out?.done?.length ?? 0) > 0) {
      await d.queue.remove(c.id);
      report.added.push(c);
      return;
    }
    await d.queue.put(withoutMark(c));
    await this.refuse(c, out?.failed?.[0]?.reason ?? "todopia did not take it.", report);
  }

  /** refuse drops a capture todopia refused for good, after onRefused kept it; a quiet run leaves it queued. */
  private async refuse(c: Capture, reason: string, report: Report): Promise<void> {
    if (!this.d.interactive) return;
    await this.d.onRefused(c, reason);
    await this.d.queue.remove(c.id);
    report.refused.push({ capture: c, reason });
  }

  /**
   * arrived reports whether an earlier send of c reached todopia: a task titled exactly as c whose id (a UUIDv7, minted
   * by todopia when it took it) is no older than SKEW_MS before c's first send.
   */
  private async arrived(c: Capture): Promise<boolean> {
    let r: ToolResult;
    try {
      r = await this.call("find_tasks", { text: Array.from(c.title).slice(0, 200).join(""), limit: 100 });
    } catch (e) {
      if (e instanceof Stopped) throw e;
      throw new Stopped(stopFor(e));
    }
    if (r.kind === "refused") throw new Stopped(LATER.test(r.message) ? "later" : "offline", r.message);
    const tasks = (r.value as { tasks?: { id?: unknown; title?: unknown }[] } | null)?.tasks ?? [];
    const since = (c.sentAt ?? c.createdAt) - SKEW_MS;
    return tasks.some(
      (t) =>
        typeof t.title === "string" &&
        typeof t.id === "string" &&
        same(t.title, c.title) &&
        (uuidv7Time(t.id) ?? -Infinity) >= since,
    );
  }

  /** call is callTool with the run's token, renewed once after a 401. */
  private async call(name: string, args: unknown): Promise<ToolResult> {
    const d = this.d;
    if (this.token === undefined) this.token = await this.tokenOr(() => d.auth.token(d.interactive));
    try {
      return await callTool(d.fetch, d.server, this.token, name, args);
    } catch (e) {
      if (!(e instanceof HttpError) || e.status !== 401) throw e;
    }
    this.token = await this.tokenOr(() => d.auth.afterUnauthorized(d.interactive));
    return callTool(d.fetch, d.server, this.token, name, args);
  }

  private async tokenOr(get: () => Promise<string | undefined>): Promise<string> {
    let t: string | undefined;
    try {
      t = await get();
    } catch (e) {
      // The person closed the sign-in, or todopia refused its code: a sign-in is still needed.
      if (e instanceof AuthError) throw new Stopped("signin");
      throw new Stopped(stopFor(e));
    }
    if (t === undefined) throw new Stopped("signin");
    return t;
  }
}

/** stopFor names a failure that is not todopia's answer: a status it sent, or the network's. */
function stopFor(e: unknown): Stop {
  if (e instanceof HttpError && e.status === 401) return "signin"; // refused again after a fresh token
  if (e instanceof HttpError && (e.status === 429 || (e.status >= 400 && e.status < 500 && e.status !== 408)))
    return "later";
  return "offline";
}

function withoutMark(c: Capture): Capture {
  const rest = { ...c };
  delete rest.sentAt;
  return rest;
}

/** same compares two titles as todopia may store them: spaces trimmed and runs of them made one. */
function same(a: string, b: string): boolean {
  const norm = (s: string) => s.trim().replace(/\s+/g, " ");
  return norm(a) === norm(b);
}

/** uuidv7Time is the millisecond timestamp in a UUIDv7's first 48 bits; undefined for any other id. */
export function uuidv7Time(id: string): number | undefined {
  const hex = id.replace(/-/g, "");
  if (!/^[0-9a-f]{32}$/i.test(hex) || hex[12] !== "7") return undefined;
  return parseInt(hex.slice(0, 12), 16);
}
