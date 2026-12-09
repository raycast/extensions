import assert from "node:assert/strict";
import { test } from "node:test";
import {
  type ApplicationIdentity,
  createSelectionService,
} from "../src/lib/selection.ts";

const app: ApplicationIdentity = {
  path: "/Applications/Editor.app",
  bundleId: "example.editor",
};
const other: ApplicationIdentity = {
  path: "/Applications/Other.app",
  bundleId: "example.other",
};

test("replaces unchanged selection exactly once, and refuses changed text or app", async () => {
  let currentApp = app;
  let selected = " original \n";
  const pasted: string[] = [];
  const service = createSelectionService({
    activeApplication: async () => currentApp,
    selectedText: async () => selected,
    paste: async (text) => {
      pasted.push(text);
    },
  });
  const snapshot = await service.capture();
  assert.ok(snapshot);
  assert.equal(snapshot.text, selected);
  await service.replace(snapshot, "Updated", () => true);
  assert.deepEqual(pasted, ["Updated"]);
  selected = "Different";
  await assert.rejects(
    service.replace(snapshot, "Do not paste", () => true),
    /changed/,
  );
  selected = snapshot.text;
  currentApp = other;
  await assert.rejects(
    service.replace(snapshot, "Do not paste", () => true),
    /changed/,
  );
  assert.deepEqual(pasted, ["Updated"]);
});

test("refuses to capture selection when the active app changes during capture", async () => {
  let calls = 0;
  const service = createSelectionService({
    activeApplication: async () => (++calls === 1 ? app : other),
    selectedText: async () => "Text",
    paste: async () => {
      assert.fail("Must not paste");
    },
  });
  assert.equal(await service.capture(), undefined);
});

test("manual text can be captured without app identity, but cannot be automatically replaced", async () => {
  const service = createSelectionService({
    activeApplication: async () => undefined,
    selectedText: async () => "Text",
    paste: async () => {
      assert.fail("Must not paste");
    },
  });
  const snapshot = await service.capture();
  assert.ok(snapshot);
  assert.equal(snapshot.app, undefined);
  await assert.rejects(
    service.replace(snapshot, "New", () => true),
    /original app/,
  );
});

test("cancellation during verification prevents any paste", async () => {
  const service = createSelectionService({
    activeApplication: async () => app,
    selectedText: async () => "Text",
    paste: async () => {
      assert.fail("Must not paste");
    },
  });
  const snapshot = await service.capture();
  assert.ok(snapshot);
  let checks = 0;
  await assert.rejects(
    service.replace(snapshot, "New", () => ++checks === 1),
    /cancelled/,
  );
  await assert.rejects(
    service.replace(snapshot, "", () => true),
    /No replacement text/,
  );
});
