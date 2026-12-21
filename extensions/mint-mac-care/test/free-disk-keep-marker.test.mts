// Only a person's click in Free Disk moves a Keep row (Mint 1.2.8, Keep removal 12-03). Mint lists Keep's rows and
// moves them only for a request that names Free Disk (`command: "mint-scan"`, from Raycast's own entry point) and
// carries the person's mark (`keepRemoval: "person"`). Raycast's AI tools, Mac Status and every other command never
// send the mark; an MCP client or `mint-cli disk clean` is refused by Mint whatever it sends (`RaycastKeepRemoval`).
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { FREE_DISK_COMMAND, KEEP_REMOVAL_PERSON, freeDiskRequest } from "../src/free-disk-list.ts";
import { nameSurfaceCommand, surfacePayload } from "../src/mint-cli.ts";
import { FREE_DISK_BODY, render, scanView, useMemo } from "./free-disk-view.mts";
import type { DiskKeep } from "../src/mint-panes.ts";

const SRC = new URL("../src/", import.meta.url).pathname;

test("Free Disk's Disk requests carry the person's mark, and Mint is sent it only from Free Disk", () => {
  assert.equal(FREE_DISK_COMMAND, "mint-scan");
  assert.deepEqual(freeDiskRequest({ action: "disk.saved" }), { action: "disk.saved", keepRemoval: "person" });
  nameSurfaceCommand(FREE_DISK_COMMAND);
  const sent = JSON.parse(
    surfacePayload(freeDiskRequest({ action: "disk.clean", sessionID: "S", itemIDs: ["K1"], confirmed: true })),
  );
  assert.equal(sent.command, "mint-scan");
  assert.equal(sent.keepRemoval, KEEP_REMOVAL_PERSON);
  // From any other command or AI tool, the mark is never sent, even when a request names it.
  for (const name of ["get-disk-overview", "get-disk-growth", "mint-status", "mint-why", "", undefined]) {
    nameSurfaceCommand(name);
    const payload = JSON.parse(surfacePayload({ action: "disk.clean", itemIDs: ["K1"], keepRemoval: "person" }));
    assert.equal(payload.keepRemoval, undefined, `${name} sent the mark`);
  }
  nameSurfaceCommand(undefined);
});

test("Free Disk asks Mint's last Scan, its own Scan and its cleans with the mark; nothing else names it", () => {
  const view = scanView;
  assert.match(view, /runMintSurface<DiskSaved>\(\s*path,\s*freeDiskRequest\(\{ action: "disk\.saved" \}\),/);
  assert.match(view, /freeDiskRequest\(\{ action: "disk\.scan", progressToken: token, \.\.\.pageOptions \}\)/);
  // Its cleans go through Free Disk's clean step (`free-disk-steps.ts`, round 13), the request built here, with the mark.
  assert.match(view, /sendClean\(\s*cli,\s*record,\s*freeDiskRequest\(\{\s*action: "disk\.clean",/);
  // Raycast's AI tools and every other command: no mark, no builder.
  const files = [
    ...readdirSync(join(SRC, "tools")).map((name) => join("tools", name)),
    ...readdirSync(SRC).filter((name) => /\.tsx?$/.test(name)),
  ].filter((name) => !["mint-scan.tsx", "free-disk-list.ts", "mint-cli.ts", "mint-panes.ts"].includes(name));
  assert.ok(files.some((name) => name.startsWith("tools")));
  for (const name of files) {
    const source = readFileSync(join(SRC, name), "utf8");
    assert.doesNotMatch(source, /keepRemoval|freeDiskRequest|KEEP_REMOVAL_PERSON/, name);
  }
});

test("Mint's last Scan brings its Keep rows into Free Disk; an older Mint's answer has none", () => {
  const sections = [{ id: "d", title: "Developer junk", items: [] }];
  const keep: DiskKeep = {
    rows: [
      {
        id: "K1",
        label: "com.example.notes",
        path: "/Users/y/Library/Containers/com.example.notes",
        sizeBytes: 4e9,
        defaultSelected: false,
        tier: "needs-review",
        group: "retained",
        keepRemoval: { removable: true, held: false, kind: "container", bytes: 5e9 },
      },
    ],
  };
  const view = (data: Record<string, unknown>) =>
    render(scanView, FREE_DISK_BODY, ["savedAnswer", "savedDisk"], { saved: { data }, keptSaved: undefined, useMemo })
      .savedDisk as { sessionID: string; keep?: DiskKeep | null };
  assert.deepEqual(view({ available: true, sessionID: "SAVED", sections, keep }).keep, keep);
  assert.equal(view({ available: true, sessionID: "SAVED", sections }).keep, undefined);
});
