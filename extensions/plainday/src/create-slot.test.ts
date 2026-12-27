// Run with: npx tsx src/create-slot.test.ts
import assert from "node:assert/strict";
import {
  cancel,
  claim,
  forgetMaybeCreated,
  holder,
  maybeCreated,
  release,
  rememberMaybeCreated,
  startSending,
  startSigningIn,
  viewClosed,
  viewLifecycle,
  type Attempt,
} from "./create-slot";

const tests: [string, () => void][] = [];
const test = (name: string, fn: () => void) => tests.push([name, fn]);
/** Each test starts with the slot free. */
const fresh = () => {
  const h = holder();
  if (h) release(h);
  forgetMaybeCreated();
};

test("a second claim while one is held gets nothing", () => {
  fresh();
  const a = claim("signing-in");
  assert.ok(a);
  assert.equal(claim("sending"), undefined);
  release(a!);
  assert.ok(claim("sending"));
});
test("Cancel while signing in frees the slot, and nothing is sent afterwards", () => {
  fresh();
  const a = claim("signing-in")!;
  assert.equal(cancel(a), true);
  assert.equal(holder(), undefined);
  assert.equal(startSending(a), false);
});
test("Cancel once the insert is being sent is too late: the slot stays held", () => {
  fresh();
  const a = claim("signing-in")!;
  assert.equal(startSending(a), true);
  assert.equal(cancel(a), false);
  assert.equal(holder(), a);
  assert.equal(claim("signing-in"), undefined);
});
test("closing the view during a sign-in abandons it and frees the slot", () => {
  fresh();
  const a = claim("signing-in")!;
  viewClosed(a);
  assert.equal(holder(), undefined);
  assert.equal(startSending(a), false);
});
test("closing the view during a send keeps the slot until the send finishes", () => {
  fresh();
  const a = claim("signing-in")!;
  startSending(a);
  viewClosed(a);
  assert.equal(holder(), a);
  release(a);
  assert.equal(holder(), undefined);
});
test("a new sign-in after the view closed (the 401 retry) abandons instead of holding the slot", () => {
  fresh();
  const a = claim("signing-in")!;
  startSending(a); // first insert sent, then Google answers 401: nothing was created
  viewClosed(a); // closed meanwhile: a send, so the slot stays held
  assert.equal(startSigningIn(a, false), false);
  assert.equal(a.abandoned, true);
  assert.equal(holder(), undefined);
});
test("a new sign-in while the view is open goes ahead", () => {
  fresh();
  const a = claim("sending")!;
  assert.equal(startSigningIn(a, true), true);
  assert.equal(a.phase, "signing-in");
});
test("a create that may have happened is remembered across views until forgotten", () => {
  fresh();
  const start = new Date(2026, 9, 2, 12, 30);
  rememberMaybeCreated({ title: "Lunch", start });
  assert.deepEqual(maybeCreated(), { title: "Lunch", start }); // what a new view sees
  forgetMaybeCreated();
  assert.equal(maybeCreated(), undefined);
});

test("the view reads as open after React's development mount, unmount, mount", () => {
  fresh();
  const open = { current: false };
  const mine: { current: Attempt | undefined } = { current: undefined };
  const effect = viewLifecycle(open, mine, () => undefined);
  const cleanup = effect();
  cleanup(); // React's development build unmounts once right after mounting…
  effect(); // …and mounts again
  assert.equal(open.current, true);
});
test("closing the view mid-sign-in abandons it, frees the slot and hides its toast", () => {
  fresh();
  const open = { current: false };
  const mine: { current: Attempt | undefined } = { current: claim("signing-in") };
  let hidden = 0;
  const cleanup = viewLifecycle(open, mine, () => hidden++)();
  assert.equal(open.current, true);
  cleanup();
  assert.equal(open.current, false);
  assert.equal(mine.current?.abandoned, true);
  assert.equal(holder(), undefined);
  assert.equal(hidden, 1);
});
test("closing the view mid-send leaves the send alone and its toast showing", () => {
  fresh();
  const open = { current: false };
  const a = claim("signing-in")!;
  startSending(a);
  const mine: { current: Attempt | undefined } = { current: a };
  let hidden = 0;
  viewLifecycle(open, mine, () => hidden++)()();
  assert.equal(a.abandoned, false);
  assert.equal(holder(), a);
  assert.equal(hidden, 0);
  release(a);
});

let failed = 0;
for (const [name, fn] of tests) {
  try {
    fn();
    console.log("ok  ", name);
  } catch (e) {
    failed++;
    console.log("FAIL", name, "\n     ", (e as Error).message.split("\n")[0]);
  }
}
process.exit(failed ? 1 : 0);
