import assert from "node:assert/strict";
import {
  accessSync,
  constants,
  existsSync,
  readdirSync,
  readFileSync,
} from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);

function readJson(relativePath) {
  return JSON.parse(readFileSync(path.join(repoRoot, relativePath), "utf8"));
}

function readText(relativePath) {
  return readFileSync(path.join(repoRoot, relativePath), "utf8");
}

function sourceFiles(directory = "src") {
  return readdirSync(path.join(repoRoot, directory), {
    withFileTypes: true,
  }).flatMap((entry) => {
    const relativePath = path.join(directory, entry.name);
    return entry.isDirectory() ? sourceFiles(relativePath) : [relativePath];
  });
}

/** Anything that would open or script the Notification Center panel. */
const PANEL_OPENING_CODE = [
  /osascript/,
  /runAppleScript/,
  /do shell script/,
  /System Events/,
  /ensureNotificationCenterIsOpen/,
  /ControlCenter/,
  /click \(first menu bar item/,
  /clearVisibleNotifications/,
  /killall NotificationCenter/,
];

const manifest = readJson("package.json");

test("Raycast manifest commands map to source and built entrypoints", () => {
  const builtManifest = readJson("dist/package.json");

  assert.deepEqual(
    builtManifest.commands.map((command) => command.name),
    manifest.commands.map((command) => command.name),
  );

  for (const command of manifest.commands) {
    const sources = [".ts", ".tsx"].map((extension) =>
      path.join(repoRoot, "src", `${command.name}${extension}`),
    );
    assert.ok(sources.some(existsSync), `src/${command.name}.ts(x) is missing`);
    assert.ok(
      existsSync(path.join(repoRoot, "dist", `${command.name}.js`)),
      `dist/${command.name}.js is missing`,
    );
  }

  // The default command clears in the background: it never shows a window.
  assert.equal(manifest.commands[0].name, "clear-notifications");
  assert.equal(manifest.commands[0].mode, "no-view");
});

test("the source never opens or scripts Notification Center", () => {
  assert.match(
    readText("src/clear-notifications.ts"),
    /export async function runClearNotifications/,
  );

  for (const file of sourceFiles()) {
    const source = readText(file);
    for (const pattern of PANEL_OPENING_CODE)
      assert.doesNotMatch(source, pattern, `${file} matches ${pattern}`);
  }
});

test("only clearing commands bundle the notification clearing engine", () => {
  for (const command of manifest.commands) {
    const builtSource = readText(`dist/${command.name}.js`);

    if (
      [
        "notification-diagnostics",
        "notification-statistics",
        "show-last-clear",
        "peek-notifications",
      ].includes(command.name)
    ) {
      assert.doesNotMatch(
        builtSource,
        /CREATE TEMP TRIGGER clear_stores|kickstart|killall|A delivered archive changed/,
      );
    } else {
      assert.match(
        builtSource,
        /Library\/Group Containers\/group\.com\.apple\.usernoted\/db2\/db/,
      );
      assert.match(builtSource, /DeliveredNotifications\.plist/);
      assert.match(builtSource, /com\.apple\.notificationcenterui\.agent/);
      assert.match(builtSource, /CREATE TEMP TRIGGER clear_stores/);
      assert.match(builtSource, /\/usr\/bin\/sqlite3/);
    }

    for (const pattern of PANEL_OPENING_CODE) {
      assert.doesNotMatch(
        builtSource,
        pattern,
        `dist/${command.name}.js matches ${pattern}`,
      );
    }
    // No shell in between: binaries are run directly.
    assert.doesNotMatch(builtSource, /\/bin\/sh\b/);
  }
});

test(
  "the packaged native summary is executable on macOS and cannot clear notifications",
  { skip: process.platform !== "darwin" },
  () => {
    const filename = path.join(
      repoRoot,
      "dist/assets/compiled_raycast_swift/BellhopPanel",
    );
    accessSync(filename, constants.X_OK);
    assert.deepEqual(
      readFileSync(filename),
      readFileSync(
        path.join(repoRoot, "assets/compiled_raycast_swift/BellhopPanel"),
      ),
    );
    const swift = ["ClearSummary", "SummaryCard", "SummaryModel", "ResultPanel"]
      .map((file) =>
        readText("BellhopPanel/Sources/BellhopPanel/" + file + ".swift"),
      )
      .join("\n");
    assert.doesNotMatch(
      swift,
      /launchctl|sqlite3|killall|DeliveredNotifications/,
    );
    assert.match(swift, /nonactivatingPanel/);
    assert.match(swift, /ignoresMouseEvents = true/);
  },
);

test("Root Search widgets ship stable read-only entry points", () => {
  const uploaded = readJson("dist/package.json");
  assert.deepEqual(uploaded.widgets, manifest.widgets);
  assert.equal(manifest.widgets.length, 3);
  for (const widget of manifest.widgets) {
    const built = readText("dist/widgets/" + widget.name + ".js");
    assert.ok(
      existsSync(path.join(repoRoot, "src/widgets/" + widget.name + ".tsx")),
    );
    assert.doesNotMatch(
      built,
      /CREATE TEMP TRIGGER clear_stores|kickstart|killall|A delivered archive changed|\.parameter set|DELETE FROM record/,
    );
    if (widget.name === "notification-activity")
      assert.doesNotMatch(
        built,
        /group\.com\.apple\.usernoted|DeliveredNotifications\.plist/,
      );
  }
});
