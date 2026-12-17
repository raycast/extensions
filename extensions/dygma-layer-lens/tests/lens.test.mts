import test from "node:test";
import assert from "node:assert/strict";
import { control, type Controller, type Preview, type Snapshot } from "../assets/lens.mts";

class FakeBazecor implements Controller {
  state: Snapshot = { pinned: false, autoShow: false, durationMs: 3000, revision: "0" };
  timer?: Preview;
  durations: number[] = [];
  calls: string[][] = [];

  read() {
    return this.state;
  }
  pending() {
    return this.timer;
  }
  save(timer?: Preview) {
    this.timer = timer;
  }

  async send(flags: string[], confirmed: (snapshot: Snapshot) => boolean) {
    this.calls.push(flags);
    const next = { ...this.state, revision: String(this.calls.length) };
    for (const flag of flags) {
      if (flag === "--toggle-lens") next.pinned = !next.pinned;
      else if (flag === "--lens-auto-show=on") next.autoShow = true;
      else if (flag === "--lens-auto-show=off") next.autoShow = false;
      else if (flag.startsWith("--lens-display-time=")) next.durationMs = 1000 * Number(flag.split("=")[1]);
      else assert.fail("Unexpected CLI flag");
    }
    assert.ok(confirmed(next));
    this.state = next;
    return next;
  }

  async schedule(_id: string, duration: number) {
    this.durations.push(duration);
  }
}

test("show and hide are idempotent and toggle works in either direction", async () => {
  const d = new FakeBazecor();
  for (const action of ["show", "show", "hide", "hide"] as const) {
    await control(d, action);
    assert.equal(d.state.pinned, action === "show");
  }
  assert.equal(d.calls.length, 2);
  assert.match(await control(d, "toggle"), /pinned$/);
  assert.ok(d.state.pinned);
  await control(d, "toggle");
  assert.ok(!d.state.pinned);
});

test("preview defaults to 10 seconds, and status is read-only", async () => {
  const d = new FakeBazecor();
  await control(d, "preview");
  assert.deepEqual(d.durations, [10]);
  assert.deepEqual(JSON.parse(await control(d, "status")), {
    pinned: true,
    until: d.timer!.until,
    autoShow: false,
    durationMs: 3000,
  });
  assert.equal(d.calls.length, 1);
  await control(d, "expire", d.timer!.id);
  assert.ok(!d.state.pinned);
  assert.equal(d.timer, undefined);
});

test("a later preview owns dismissal, even if an old timer fires twice", async () => {
  const d = new FakeBazecor();
  await control(d, "preview", "2s");
  const old = d.timer!.id;
  await control(d, "preview", " 15 ");
  const current = d.timer!.id;
  assert.notEqual(current, old);
  await control(d, "expire", old);
  assert.equal(d.timer?.id, current);
  assert.equal(d.calls.length, 1);
  await control(d, "expire", current);
  await control(d, "expire", current);
  assert.equal(d.calls.length, 2);
  assert.ok(!d.state.pinned);
});

test("preview leaves an existing pin alone", async () => {
  const d = new FakeBazecor();
  d.state.pinned = true;
  await control(d, "preview");
  assert.equal(d.calls.length, 0);
  assert.equal(d.durations.length, 0);
});

for (const action of ["show", "hide", "toggle"] as const) {
  test(action + " cancels pending dismissal", async () => {
    const d = new FakeBazecor();
    await control(d, "preview", "5");
    const id = d.timer!.id;
    await control(d, action);
    await control(d, "expire", id);
    assert.equal(d.state.pinned, action === "show");
    assert.equal(d.timer, undefined);
  });
}

test("do not toggle after a restart or an external change to the pin", async () => {
  for (const pinned of [true, false]) {
    const d = new FakeBazecor();
    await control(d, "preview", "10");
    d.state = { ...d.state, pinned, revision: "external" };
    await control(d, "expire", d.timer!.id);
    assert.equal(d.calls.length, 1);
    assert.equal(d.state.pinned, pinned);
  }
});

test("auto-show uses the saved duration unless a value is supplied", async () => {
  const d = new FakeBazecor();
  await control(d, "enable-auto");
  assert.deepEqual(d.calls[0], ["--lens-auto-show=on"]);
  await control(d, "enable-auto", "10");
  assert.deepEqual(d.calls[1], ["--lens-display-time=10", "--lens-auto-show=on"]);
  await control(d, "disable-auto");
  assert.equal(d.state.durationMs, 10000);
  assert.ok(!d.state.autoShow && !d.state.pinned);
});

test("changing auto-show through Raycast keeps the current timer", async () => {
  const d = new FakeBazecor();
  await control(d, "preview", "30");
  const id = d.timer!.id;
  await control(d, "enable-auto", "2");
  await control(d, "expire", id);
  assert.ok(!d.state.pinned && d.state.autoShow);
});

test("invalid arguments never reach Bazecor", async () => {
  const d = new FakeBazecor();
  for (const value of ["0", "-1", "1.5", "3601", "1s extra", "--quit", "1; echo"]) {
    await assert.rejects(control(d, "preview", value), /whole number/);
  }
  await assert.rejects(control(d, "enable-auto", "11"), /whole number/);
  assert.equal(d.calls.length, 0);
});

test("failed scheduling restores visibility", async () => {
  const d = new FakeBazecor();
  d.schedule = async () => {
    throw new Error("unavailable");
  };
  await assert.rejects(control(d, "preview"), /timer/);
  assert.ok(!d.state.pinned);
  assert.equal(d.timer, undefined);
});
