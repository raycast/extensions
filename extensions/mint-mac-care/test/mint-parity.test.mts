import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  NATIVE_APPROVAL_CAPABILITY,
  allowanceLine,
  conversationReceipt,
  handlingRows,
  hasCapability,
  historyRows,
  notApprovedText,
  pictureRemovalReceipt,
  pictureRows,
  picturesChanged,
  trashReceipt,
  trashRows,
} from "../src/mint-parity.ts";

test("the commands Mint confirms need Mint's own window, never the extension's flag", () => {
  assert.equal(
    hasCapability({ capabilities: ["surface.v1", NATIVE_APPROVAL_CAPABILITY] }, NATIVE_APPROVAL_CAPABILITY),
    true,
  );
  // 1.1.3 and an early 1.2 build: native approval for MCP only.
  assert.equal(
    hasCapability({ capabilities: ["surface.v1", "mcp.native-approval.v1"] }, NATIVE_APPROVAL_CAPABILITY),
    false,
  );
  assert.equal(hasCapability(undefined, NATIVE_APPROVAL_CAPABILITY), false);
});

test("a request Mint's window did not approve says nothing changed", () => {
  assert.equal(notApprovedText({ removedCount: 2 } as never), undefined);
  assert.equal(
    notApprovedText({ cancelled: true, started: false, approval: "cancelled" }),
    "Not confirmed in Mint. Nothing changed.",
  );
  assert.equal(
    notApprovedText({ cancelled: true, started: false, approval: "declined" }),
    "Not confirmed in Mint. Nothing changed.",
  );
  assert.equal(
    notApprovedText({ cancelled: true, started: false, approval: "expired" }),
    "The confirmation in Mint expired. Nothing changed.",
  );
  assert.equal(notApprovedText({ cancelled: true, started: false, notice: "Mint's words" }), "Mint's words");
  // Cancelled while running is a receipt, not a refusal.
  assert.equal(notApprovedText({ cancelled: true, started: true }), undefined);
});

test("the Trash lists largest first and says what a removal kept", () => {
  const rows = trashRows({
    sessionID: "s",
    complete: true,
    items: [
      { id: "a", path: "/a", name: "a", bytes: 10, isDirectory: false, inICloud: false, needsAdministrator: false },
      { id: "b", path: "/b", name: "b", bytes: 30, isDirectory: true, inICloud: true, needsAdministrator: false },
    ],
  });
  assert.deepEqual(
    rows.map((row) => row.id),
    ["b", "a"],
  );
  assert.equal(trashReceipt({ removedCount: 2, physicallyReclaimedBytes: 2_000_000 }), "2 items deleted · 2 MB freed");
  assert.equal(
    trashReceipt({
      removedCount: 1,
      failedCount: 1,
      physicallyReclaimedBytes: 0,
      failures: [{ name: "x", reason: "in use" }],
    }),
    "1 item deleted · 0 B freed · 1 kept: in use",
  );
});

test("a conversation run says what changed in the verb's words", () => {
  assert.equal(
    conversationReceipt("agents.delete", { deletedCount: 3, physicallyReclaimedBytes: 5_000_000 }),
    "3 files deleted · 5 MB freed",
  );
  assert.equal(
    conversationReceipt("agents.remove-media", { changedCount: 1, physicallyReclaimedBytes: 1_000, failures: ["x"] }),
    "Pictures removed from 1 file · 1 KB freed · 1 left as they were",
  );
  assert.equal(
    conversationReceipt("agents.optimize", { changedCount: 2, physicallyReclaimedBytes: 0 }),
    "2 files optimized · 0 B back",
  );
});

test("kept pictures go last, the rest by what removing them saves", () => {
  const rows = pictureRows({
    sessionID: "p",
    source: "conversations",
    items: [
      { id: "k", copies: 1, estimatedSavingBytes: 900, mime: "image/png", files: [], kept: true },
      { id: "s", copies: 1, estimatedSavingBytes: 10, mime: "image/png", files: [], kept: false },
      { id: "l", copies: 2, estimatedSavingBytes: 500, mime: "image/png", files: [], kept: false },
    ],
  });
  assert.deepEqual(
    rows.map((row) => row.id),
    ["l", "s", "k"],
  );
});

// Greptile on raycast/extensions#33320: 101 chosen, 100 sent, and the toast
// said 101. A receipt counts what Mint's fresh review shows changed.
test("a picture receipt counts only what Mint changed", () => {
  const review = (items: Array<{ id: string; kept: boolean }>) => ({
    sessionID: "next",
    source: "conversations" as const,
    items: items.map((item) => ({
      ...item,
      copies: 1,
      estimatedSavingBytes: 1,
      mime: "image/png",
      files: ["/c.jsonl"],
    })),
  });
  // "b" is still in a conversation Mint could not change.
  const removed = {
    physicallyReclaimedBytes: 3_000_000,
    review: review([
      { id: "b", kept: false },
      { id: "z", kept: true },
    ]),
  };
  assert.equal(picturesChanged(["a", "b", "c"], removed), 2);
  assert.equal(
    pictureRemovalReceipt(["a", "b", "c"], removed),
    "2 pictures removed · 3 MB freed · 1 left as they were",
  );
  assert.equal(pictureRemovalReceipt(["a"], { savedBytes: 0, review: review([]) }), "1 picture removed · 0 B freed");
  // Mint did not remove them: its own reason follows, a sentence or a `{ reason }` row.
  const refused = {
    failures: ["Your free cleanup is used up."],
    review: review([
      { id: "a", kept: false },
      { id: "b", kept: false },
    ]),
  };
  assert.equal(
    pictureRemovalReceipt(["a", "b"], refused),
    "0 pictures removed · 0 B freed · 2 left as they were: Your free cleanup is used up.",
  );
  assert.equal(
    pictureRemovalReceipt(["a", "b"], { ...refused, failures: [{ path: "/c.jsonl", reason: "File changed." }] }),
    "0 pictures removed · 0 B freed · 2 left as they were: File changed.",
  );
  assert.equal(
    pictureRemovalReceipt(["a", "b", "c"], { ...removed, failures: ["Not used: all but one went."] }),
    "2 pictures removed · 3 MB freed · 1 left as they were: Not used: all but one went.",
  );
  // No fresh review (Mint could not read it again): Mint's own count of conversations changed.
  assert.equal(picturesChanged(["a"], { changedCount: 2 }), undefined);
  assert.equal(
    pictureRemovalReceipt(["a"], { changedCount: 2, savedBytes: 5_000 }),
    "Pictures removed from 2 conversations · 5 KB freed",
  );
  // Keep: only the pictures that now carry the choice.
  const kept = {
    review: review([
      { id: "a", kept: true },
      { id: "b", kept: false },
    ]),
  };
  assert.equal(picturesChanged(["a", "b"], kept, true), 1);
  assert.equal(picturesChanged(["a", "b"], kept, false), 1);
});

test("history merges the four logs newest first", () => {
  const rows = historyRows({
    disk: [
      {
        date: "2026-11-01T10:00:00Z",
        freedBytes: 2_000_000_000,
        itemCount: 4,
        movedToTrash: true,
        autoCareBucket: null,
      },
      {
        date: "2026-11-03T10:00:00Z",
        freedBytes: 1_000_000,
        itemCount: 1,
        lossless: true,
        autoCareBucket: "optimizable",
      },
    ],
    memory: [
      {
        date: "2026-11-02T10:00:00Z",
        freedBytes: 500_000_000,
        quitCount: 2,
        quitNames: ["Slack", "Zoom"],
        wasAutomatic: false,
      },
    ],
    organize: [{ date: "2026-11-04T10:00:00Z", filesMoved: 12, folderCount: 1 }],
    uninstall: [{ date: "2026-10-30T10:00:00Z", appName: "Foo", freedBytes: 80_000_000, appCount: 1 }],
  });
  assert.deepEqual(
    rows.map((row) => row.kind),
    ["organize", "disk", "memory", "disk", "uninstall"],
  );
  assert.equal(rows[1].title, "1 MB optimized, nothing deleted");
  assert.equal(rows[1].automatic, true);
  assert.equal(rows[2].detail, "Slack, Zoom");
  assert.equal(rows[3].title, "2 GB moved to the Trash");
  assert.equal(historyRows(undefined).length, 0);
});

test("Protect comes before Needs Review", () => {
  const rows = handlingRows({
    permissions: [
      { id: "1", path: "/b", level: "needs_review", source: "user" },
      { id: "2", path: "/z", level: "protect", source: "user" },
      { id: "3", path: "/a", level: "protect", source: "user" },
    ],
  });
  assert.deepEqual(
    rows.map((row) => row.path),
    ["/a", "/z", "/b"],
  );
});

test("the allowance line shows only on a plan with a limit", () => {
  const now = new Date("2026-11-05T12:00:00Z");
  assert.equal(allowanceLine({ remainingCleanupBytes: null }, now), undefined);
  assert.equal(
    allowanceLine({ remainingCleanupBytes: 400_000_000, cleanupAllowanceResetsAt: "2026-11-09T08:00:00Z" }, now),
    "400 MB free to clean or organize this week · back in 4 days",
  );
  assert.equal(allowanceLine({ remainingCleanupBytes: 0 }, now), "0 B free to clean or organize this week");
});

// Yukun, 2026-11-12, approving output/raycast-redesign-2026-11-12/: eight commands. Optimize Storage merged into
// Free Disk, Auto Care into Mac Status, Undo Mint Action into Mint History; Empty Trash and File Handling dropped.
// A surviving command keeps its name, so people's hotkeys still work.
// Yukun, 2026-12-04 ("我们要不要做两个…快捷程序？…Yes, both now"): a ninth, Get Back Space, after Free Disk.
// Yukun, 2026-12-23 ("先做这两个"): a tenth, AI Agents, before AI Conversations, and the home-screen widget.
// Since 2026-12-30 ("只拿不删的", "一起改") it takes Optimizable alone.
// Yukun, 2026-12-30 ("开始做"): an eleventh, Mint Insights, after Get Back Space.
test("Raycast has the eleven approved commands, in their order, and none of the five it gave up", () => {
  const manifest = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as {
    commands: Array<{ name: string; title: string }>;
  };
  assert.deepEqual(
    manifest.commands.map((command) => `${command.name}:${command.title}`),
    [
      "mint-status:Mac Status",
      "mint-scan:Free Disk",
      "mint-get-back-space:Get Back Space",
      "mint-insights:Mint Insights",
      "mint-memory:Free Memory",
      "mint-organize:Organize a Folder",
      "mint-why:Show Disk Growth",
      "mint-uninstall:Uninstall App",
      "mint-agents:AI Agents",
      "mint-conversations:AI Conversations",
      "mint-history:Mint History",
    ],
  );
  const { widgets } = manifest as unknown as { widgets: Array<{ name: string; title: string }> };
  assert.deepEqual(
    widgets.map((widget) => `${widget.name}:${widget.title}`),
    ["ai-agents:AI on This Mac"],
  );
  assert.match(readFileSync(new URL("../src/widgets/ai-agents.tsx", import.meta.url), "utf8"), /<Widget\.Stats\n/);
  for (const gone of ["mint-optimize", "mint-autocare", "mint-undo", "mint-trash", "mint-handling"]) {
    assert.throws(() => readFileSync(new URL(`../src/${gone}.tsx`, import.meta.url)), gone);
  }
});

// Yukun, 2026-11-12: Mint's own window has no place for cleanup rules, so Raycast offers none.
test("Raycast has no Cleanup Rules command", () => {
  const manifest = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as {
    commands: Array<{ name: string; title: string }>;
  };
  assert.ok(!manifest.commands.some((command) => command.name === "mint-rules" || command.title === "Cleanup Rules"));
  assert.throws(() => readFileSync(new URL("../src/mint-rules.tsx", import.meta.url)));
});
