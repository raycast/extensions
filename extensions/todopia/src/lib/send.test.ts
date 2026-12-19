import { describe, expect, it } from "vitest";
import { Capture, newCapture } from "./capture";
import { authorizer, setup, uuidv7 } from "./fake.test-util";
import { send, uuidv7Time } from "./send";

function capture(title: string, at: number, id = title, notes?: string): Capture {
  return newCapture(title, notes, at, id)!;
}

describe("send", () => {
  it("sends a capture to create_tasks in the Inbox and removes it once todopia has it", async () => {
    const s = setup();
    await s.queue.put(capture("Buy milk", s.server.now, "a", "2%"));
    const r = await send(s.deps);
    expect(r.added.map((c) => c.title)).toEqual(["Buy milk"]);
    expect(r.stop).toBeUndefined();
    expect(s.server.tasks).toMatchObject([{ title: "Buy milk", description: "2%" }]);
    const call = s.server.calls.find((c) => c.tool === "create_tasks")!.body as { params: { arguments: unknown } };
    expect(call.params.arguments).toEqual({ tasks: [{ title: "Buy milk", description: "2%" }] });
    expect(await s.queue.list()).toEqual([]);
    expect(s.kv.map.has("lease")).toBe(false);
  });

  it("sends the oldest first, one call per capture", async () => {
    const s = setup();
    await s.queue.put(capture("second", s.server.now + 1));
    await s.queue.put(capture("first", s.server.now));
    await send(s.deps);
    expect(s.server.tasks.map((t) => t.title)).toEqual(["first", "second"]);
    expect(s.server.calls.filter((c) => c.tool === "create_tasks")).toHaveLength(2);
  });

  it("keeps the capture, unmarked, when there is no network", async () => {
    const s = setup();
    const c = capture("Call mum", s.server.now);
    await s.queue.put(c);
    s.server.fail("/mcp", { kind: "offline" });
    const r = await send(s.deps);
    expect(r).toMatchObject({ added: [], stop: "offline" });
    expect(await s.queue.list()).toEqual([c]); // no sentAt: it never left, so no check before the next send
    await send(s.deps);
    expect(s.server.calls.filter((x) => x.tool === "find_tasks")).toHaveLength(0);
    expect(s.server.tasks.map((t) => t.title)).toEqual(["Call mum"]);
  });

  it("never sends twice a capture whose answer was lost after todopia took it", async () => {
    const s = setup();
    await s.queue.put(capture("Pay rent", s.server.now));
    s.server.fail("/mcp", { kind: "lost" }, "create_tasks");
    const first = await send(s.deps);
    expect(first.stop).toBe("offline");
    const [kept] = await s.queue.list();
    expect(kept.sentAt).toBe(s.server.now); // marked: it may have arrived
    s.server.now += 60_000;
    const second = await send(s.deps);
    expect(second.added.map((c) => c.title)).toEqual(["Pay rent"]);
    expect(s.server.tasks.map((t) => t.title)).toEqual(["Pay rent"]); // once
    expect(s.server.calls.filter((c) => c.tool === "create_tasks")).toHaveLength(1);
    expect(await s.queue.list()).toEqual([]);
  });

  it("sends a marked capture again when the check finds it did not arrive", async () => {
    const s = setup();
    await s.queue.put(capture("Water plants", s.server.now));
    s.server.fail("/mcp", { kind: "status", status: 502 }, "create_tasks"); // a proxy's error: may have arrived
    await send(s.deps);
    expect((await s.queue.list())[0].sentAt).toBeDefined();
    const r = await send(s.deps);
    expect(r.added).toHaveLength(1);
    expect(s.server.tasks.map((t) => t.title)).toEqual(["Water plants"]);
    expect(s.server.calls.map((c) => c.tool)).toEqual(["create_tasks", "find_tasks", "create_tasks"]);
  });

  it("does not take an older task of the same title for the capture's arrival", async () => {
    const s = setup();
    s.server.tasks.push({ id: uuidv7(s.server.now - 10 * 60_000), title: "Gym" }); // ten minutes before
    await s.queue.put({ ...capture("Gym", s.server.now), sentAt: s.server.now });
    await send(s.deps);
    expect(s.server.tasks.map((t) => t.title)).toEqual(["Gym", "Gym"]);
  });

  it("keeps a marked capture when the check cannot run", async () => {
    const s = setup();
    const c = { ...capture("Gym", s.server.now), sentAt: s.server.now };
    await s.queue.put(c);
    s.server.fail("/mcp", { kind: "offline" }, "find_tasks");
    const r = await send(s.deps);
    expect(r.stop).toBe("offline");
    expect(await s.queue.list()).toEqual([c]);
    expect(s.server.calls.filter((x) => x.tool === "create_tasks")).toHaveLength(0);
  });

  it("refreshes an expired token before the call", async () => {
    const s = setup({ tokens: { accessToken: "tpa_old", refreshToken: "tpr_1", expired: true } });
    await s.queue.put(capture("A", s.server.now));
    const r = await send(s.deps);
    expect(r.added).toHaveLength(1);
    expect(s.server.calls[0].path).toBe("/oauth/token");
    expect(s.tokens.tokens?.refreshToken).toBe("tpr_m1"); // the rotated one
  });

  it("refreshes once after a 401 and sends", async () => {
    const s = setup({ tokens: { accessToken: "tpa_revoked", refreshToken: "tpr_1", expired: false } });
    await s.queue.put(capture("A", s.server.now));
    const r = await send(s.deps);
    expect(r.added).toHaveLength(1);
    expect(s.server.calls.map((c) => c.path)).toEqual(["/mcp", "/oauth/token", "/mcp"]);
  });

  it("opens a sign-in when the refresh is refused, in a run the person started", async () => {
    const az = authorizer();
    const s = setup({ tokens: { accessToken: "tpa_x", refreshToken: "tpr_stale", expired: true }, authorizer: az });
    await s.queue.put(capture("A", s.server.now));
    const r = await send(s.deps);
    expect(az.opened).toBe(1);
    expect(r.added).toHaveLength(1);
  });

  it("never opens a sign-in in a quiet run (Quick Add opening), and keeps the capture unmarked", async () => {
    const az = authorizer();
    const s = setup({ tokens: undefined, interactive: false, authorizer: az });
    const c = capture("A", s.server.now);
    await s.queue.put(c);
    const r = await send(s.deps);
    expect(az.opened).toBe(0);
    expect(r.stop).toBe("signin");
    expect(await s.queue.list()).toEqual([c]);
    expect(s.server.calls).toEqual([]);
  });

  it("keeps the capture when the person closes the sign-in", async () => {
    const s = setup({ tokens: undefined, authorizer: authorizer(new Error("User cancelled")) });
    const c = capture("A", s.server.now);
    await s.queue.put(c);
    const r = await send(s.deps);
    expect(r.stop).toBe("signin");
    expect(await s.queue.list()).toEqual([c]);
  });

  it.each([
    ["view-only", "This assistant was connected with view-only access."],
    ["paused", "Your todopia trial has ended, so changes are paused. You can still ask about your plans."],
    ["later", "Too many requests — try again in 3 seconds."],
    ["later", "Something went wrong in todopia. Please try again in a moment."],
  ])("keeps the capture, unmarked, on the refusal that is not about it (%s)", async (stop, message) => {
    const s = setup();
    const c = capture("A", s.server.now);
    await s.queue.put(c);
    s.server.fail("/mcp", { kind: "refuse", message }, "create_tasks");
    const r = await send(s.deps);
    expect(r).toMatchObject({ stop, detail: message, added: [], refused: [] });
    expect(await s.queue.list()).toEqual([c]);
  });

  it("hands a capture todopia refuses for good to onRefused, then drops it and goes on", async () => {
    const s = setup();
    await s.queue.put(capture("bad", s.server.now));
    await s.queue.put(capture("good", s.server.now + 1));
    s.server.fail("/mcp", { kind: "refuse", message: "The title is over 500 characters." }, "create_tasks");
    const r = await send(s.deps);
    expect(s.refused).toEqual([{ title: "bad", reason: "The title is over 500 characters." }]);
    expect(r.refused.map((x) => x.capture.title)).toEqual(["bad"]);
    expect(r.added.map((x) => x.title)).toEqual(["good"]);
    expect(await s.queue.list()).toEqual([]);
  });

  it("leaves a refused capture queued in a quiet run", async () => {
    const s = setup({ interactive: false });
    const c = capture("bad", s.server.now);
    await s.queue.put(c);
    s.server.fail("/mcp", { kind: "refuse", message: "No." }, "create_tasks");
    const r = await send(s.deps);
    expect(s.refused).toEqual([]);
    expect(r.refused).toEqual([]);
    expect(await s.queue.list()).toEqual([c]);
  });

  it("sends nothing while another run holds the lease, and everything once it lapses", async () => {
    const s = setup();
    await s.queue.put(capture("A", s.server.now));
    expect(await s.queue.acquire("run-2", s.server.now)).toBe(true);
    expect((await send(s.deps)).stop).toBe("busy");
    expect(s.server.calls).toEqual([]);
    s.server.now += 31_000;
    expect((await send(s.deps)).added).toHaveLength(1);
  });

  it("does nothing, not even a token, when the queue is empty", async () => {
    const s = setup({ tokens: { accessToken: "x", refreshToken: "y", expired: true } });
    expect(await send(s.deps)).toEqual({ added: [], refused: [] });
    expect(s.server.calls).toEqual([]);
  });
});

describe("uuidv7Time", () => {
  it("reads a UUIDv7's milliseconds and nothing else", () => {
    expect(uuidv7Time(uuidv7(1_765_000_000_123))).toBe(1_765_000_000_123);
    expect(uuidv7Time("5f1e2d3c-4b5a-4978-8a6b-5c4d3e2f1a0b")).toBeUndefined(); // v4
    expect(uuidv7Time("nope")).toBeUndefined();
  });
});
