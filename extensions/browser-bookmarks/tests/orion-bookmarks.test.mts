import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import {
  ORION_DEFAULT_PROFILE,
  extractOrionBookmarks,
  orionProfileToRead,
  parseOrionProfiles,
  readOrionBookmarks,
  readOrionProfiles,
} from "../src/utils/orionBookmarks.ts";

test("parseOrionProfiles reads default and secondary profiles", () => {
  const profiles = parseOrionProfiles([
    {
      defaults: { name: "Default" },
      profiles: [
        { identifier: "11111111-2222-3333-4444-555555555555", name: "Work" },
        { identifier: "AAAAAAAA-BBBB-CCCC-DDDD-EEEEEEEEEEEE", name: "  " },
        { identifier: "11111111-2222-3333-4444-555555555555", name: "Duplicate" },
      ],
    },
  ]);

  assert.deepEqual(profiles, [
    { path: ORION_DEFAULT_PROFILE, name: "Default" },
    { path: "11111111-2222-3333-4444-555555555555", name: "Work" },
    { path: "AAAAAAAA-BBBB-CCCC-DDDD-EEEEEEEEEEEE", name: "AAAAAAAA-BBBB-CCCC-DDDD-EEEEEEEEEEEE" },
  ]);
});

test("orionProfileToRead keeps valid profile and falls back to default", () => {
  const profiles = [
    { path: ORION_DEFAULT_PROFILE, name: "Default" },
    { path: "work-id", name: "Work" },
  ];

  assert.equal(orionProfileToRead(profiles, "work-id"), "work-id");
  assert.equal(orionProfileToRead(profiles, "deleted-id"), ORION_DEFAULT_PROFILE);
  assert.equal(orionProfileToRead(profiles, ""), ORION_DEFAULT_PROFILE);
});

test("extractOrionBookmarks builds nested folder paths and ignores invalid entries", () => {
  const result = extractOrionBookmarks([
    {
      bar: { id: "bar", type: "folder", title: "Bookmarks Bar", parentId: "root" },
      dev: { id: "dev", type: "folder", title: "Dev", parentId: "bar" },
      cycleA: { id: "cycleA", type: "folder", title: "CycleA", parentId: "cycleB" },
      cycleB: { id: "cycleB", type: "folder", title: "CycleB", parentId: "cycleA" },
      b1: { id: "b1", type: "bookmark", title: "GitHub", url: "https://github.com", parentId: "dev" },
      b2: { id: "b2", type: "bookmark", title: "   ", url: "https://kagi.com", parentId: "top" },
      b3: { id: "b3", type: "bookmark", title: "No URL", parentId: "bar" },
    },
  ]);

  assert.deepEqual(
    result.folders.filter((f) => f.id === "bar" || f.id === "dev"),
    [
      { id: "bar", title: "Bookmarks Bar", icon: "orion.png" },
      { id: "dev", title: "Bookmarks Bar/Dev", icon: "orion.png" },
    ],
  );
  assert.deepEqual(result.bookmarks, [
    { id: "b1", title: "GitHub", url: "https://github.com", folder: "Bookmarks Bar/Dev" },
    { id: "b2", title: "https://kagi.com", url: "https://kagi.com", folder: "" },
  ]);
});

test("readOrionProfiles and readOrionBookmarks parse plist files and handle missing files", async () => {
  const root = await mkdtemp(join(tmpdir(), "orion-bookmarks-"));

  try {
    const missingProfiles = await readOrionProfiles(root);
    assert.deepEqual(missingProfiles, [{ path: ORION_DEFAULT_PROFILE, name: ORION_DEFAULT_PROFILE }]);

    const missingBookmarks = await readOrionBookmarks(root, ORION_DEFAULT_PROFILE);
    assert.deepEqual(missingBookmarks, { bookmarks: [], folders: [] });

    await writeFile(
      join(root, "profiles"),
      `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>defaults</key>
  <dict><key>name</key><string>Personal</string></dict>
  <key>profiles</key>
  <array>
    <dict>
      <key>identifier</key><string>work-profile</string>
      <key>name</key><string>Work</string>
    </dict>
  </array>
</dict>
</plist>`,
    );

    await mkdir(join(root, "work-profile"));
    await writeFile(
      join(root, "work-profile", "favourites.plist"),
      `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>folder-1</key>
  <dict>
    <key>id</key><string>folder-1</string>
    <key>type</key><string>folder</string>
    <key>title</key><string>Tools</string>
    <key>parentId</key><string>root</string>
  </dict>
  <key>bookmark-1</key>
  <dict>
    <key>id</key><string>bookmark-1</string>
    <key>type</key><string>bookmark</string>
    <key>title</key><string>Raycast</string>
    <key>url</key><string>https://raycast.com</string>
    <key>parentId</key><string>folder-1</string>
  </dict>
</dict>
</plist>`,
    );

    assert.deepEqual(await readOrionProfiles(root), [
      { path: ORION_DEFAULT_PROFILE, name: "Personal" },
      { path: "work-profile", name: "Work" },
    ]);

    assert.deepEqual(await readOrionBookmarks(root, "work-profile"), {
      folders: [{ id: "folder-1", title: "Tools", icon: "orion.png" }],
      bookmarks: [{ id: "bookmark-1", title: "Raycast", url: "https://raycast.com", folder: "Tools" }],
    });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("readOrionBookmarks propagates permission errors instead of returning empty", async () => {
  await assert.rejects(
    readOrionBookmarks("/orion", ORION_DEFAULT_PROFILE, async () => {
      throw Object.assign(new Error("EACCES: permission denied"), { code: "EACCES" });
    }),
    /permission denied/,
  );
});
