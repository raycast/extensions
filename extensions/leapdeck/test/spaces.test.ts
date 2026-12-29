import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer, type Socket } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { byDisplay, lastingTarget, watchSpaces, type Listing, type Space } from "../src/spaces.ts";

const space = (number: number, name: string, macOSName = name, display = "A"): Space => ({
  number,
  position: number,
  name,
  macOSName,
  kind: "desktop",
  display,
  showing: false,
});

const listing = (...spaces: Space[]): Listing => ({
  pro: true,
  displays: [
    { id: "A", name: "Built-in", menuBar: true },
    { id: "B", name: "Dell", menuBar: false },
  ],
  spaces,
});

test("a lasting link takes the name, which follows the Space", () => {
  const spaces = [space(1, "Work", "Desktop"), space(2, "Safari")];
  assert.equal(lastingTarget(spaces[0], spaces), "Work");
  assert.equal(lastingTarget(spaces[1], spaces), "Safari");
});

test("a name another Space answers to first is linked by number", () => {
  // Leapdeck goes to the first of two, and counts neither case nor accents.
  const spaces = [space(1, "Work"), space(2, "wórk")];
  assert.equal(lastingTarget(spaces[0], spaces), "Work");
  assert.equal(lastingTarget(spaces[1], spaces), "2");
});

test("a name that is all digits would be read as a number", () => {
  const spaces = [space(1, "Work"), space(2, "2026")];
  assert.equal(lastingTarget(spaces[1], spaces), "2");
});

test("Spaces are grouped by display, and an empty display is left out", () => {
  const groups = byDisplay(listing(space(1, "Work"), space(2, "Mail")));
  assert.deepEqual(
    groups.map((group) => [group.display.name, group.spaces.map((one) => one.number)]),
    [["Built-in", [1, 2]]],
  );
});

test("the list arrives, follows changes, and is null once Leapdeck quits", async () => {
  const folder = mkdtempSync(join(tmpdir(), "leapdeck-"));
  const path = join(folder, "spaces.sock");
  const readers: Socket[] = [];
  const server = createServer((socket) => {
    readers.push(socket);
    const line = JSON.stringify(listing(space(1, "Work"))) + "\n";
    // In two pieces, as a long line may come.
    socket.write(line.slice(0, 20));
    setTimeout(() => socket.write(line.slice(20)), 20);
  });
  await new Promise<void>((resolve) => server.listen(path, resolve));

  const seen: (string[] | null)[] = [];
  let changed = () => {};
  const next = () => new Promise<void>((resolve) => (changed = resolve));
  let wait = next();
  const stop = watchSpaces((now) => {
    seen.push(now && now.spaces.map((one) => one.name));
    changed();
  }, path);
  await wait;
  wait = next();
  readers[0].write(JSON.stringify(listing(space(1, "Work"), space(2, "Mail"))) + "\n");
  await wait;
  wait = next();
  server.close();
  readers[0].destroy();
  await wait;
  stop();
  rmSync(folder, { recursive: true });
  assert.deepEqual(seen, [["Work"], ["Work", "Mail"], null]);
});

test("nobody there is null at once", async () => {
  const seen = await new Promise((resolve) => {
    const stop = watchSpaces((now) => {
      stop();
      resolve(now);
    }, "/tmp/leapdeck-no-such.sock");
  });
  assert.equal(seen, null);
});
