// macOS integration check. All input is synthetic. Never launches Raycast,
// reads notification stores or calls the system refresh commands.
import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import {
  mkdtempSync,
  mkdirSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { panelContent } from "../src/lib/breakdown.ts";
import {
  activityContent,
  peekContent,
  replayContent,
} from "../src/lib/insights.ts";
import { accumulate, readStatistics } from "../src/lib/statistics.ts";

if (process.platform !== "darwin")
  throw new Error("The native presentation test needs macOS.");
const { values } = parseArgs({
  options: {
    coverage: { type: "boolean" },
    live: { type: "boolean" },
    previews: { type: "boolean" },
  },
});
const root = fileURLToPath(new URL("../", import.meta.url));
const scratch = mkdtempSync(path.join(tmpdir(), "clear-panel-test-"));
const output = path.join(root, ".notification-verification", "panels");
const binary = values.coverage
  ? path.join(scratch, "clear-summary")
  : path.join(root, "assets", "compiled_raycast_swift", "BellhopPanel");
const env = values.coverage
  ? { ...process.env, LLVM_PROFILE_FILE: path.join(scratch, "%p.profraw") }
  : process.env;
const fixed = new Date(2026, 11, 12, 9, 47);
const apps = [
  ["com.apple.MobileSMS", "Messages", 12],
  ["com.apple.mail", "Mail", 7],
  ["com.apple.reminders", "Reminders", 3],
  ["com.apple.iCal", "Calendar", 2],
];
const names = new Map(
  apps.map(([identifier, name]) => [identifier.toLowerCase(), name]),
);
const counts = apps.map(([identifier, , notifications]) => ({
  identifier,
  notifications,
}));
const cleared = panelContent(
  { outcome: "cleared", title: "Cleared", apps: counts, kept: 3 },
  names,
);
const sources = counts.map((app, i) => ({
  ...app,
  latest: +fixed - [2, 15, 60, 300][i] * 60_000,
}));
const peek = peekContent(
  sources,
  [{ identifier: "com.apple.reminders" }],
  names,
  +fixed,
);
const replay = replayContent(
  { apps: counts, at: +fixed, kept: 3, incomplete: false },
  names,
);
let history = readStatistics();
const byDay = [
  [6, 3, 2, 1],
  [14, 10, 5, 2],
  [5, 0, 2, 1],
  [10, 8, 3, 2],
  [0, 0, 0, 0],
  [37, 21, 6, 6],
  [12, 7, 3, 2],
];
for (const [i, row] of byDay.entries()) {
  if (!row.some(Boolean)) continue;
  history = accumulate(
    history,
    counts.map((app, index) => ({ ...app, notifications: row[index] })),
    12,
    16,
    new Date(2026, 11, 6 + i),
  );
}
const week = activityContent(history, "week", names, fixed);
const month = activityContent(history, "month", names, fixed);
const empty = { title: "Nothing to clear", rows: [] };
const pending = {
  ...cleared,
  kind: "pending",
  subtitle: "Refreshing Notification Center…",
};
const stress = {
  ...cleared,
  title: "12,845 notifications cleared",
  subtitle: "12 apps · 56 kept",
  rows: [
    {
      identifier: "example.none",
      name: "A very long name that must leave the count readable",
      count: 12008,
    },
    ...cleared.rows,
    { identifier: "", name: "Unknown Source", count: 800 },
    { identifier: "com.example.x", name: "Archive", count: 0 },
    { name: "5 more apps", count: 13 },
  ],
};

/** Verify the actual raster dimensions before emitting optional, example-only review files. */
function render(name, content) {
  const png = execFileSync(binary, ["--render"], {
    env,
    input: JSON.stringify(content),
    timeout: 8000,
    maxBuffer: 4000000,
  });
  assert.deepEqual(
    png.subarray(0, 8),
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  );
  const width = png.readUInt32BE(16),
    height = png.readUInt32BE(20);
  assert.equal(width, 616, name);
  assert.ok(height >= 118 && height < 1050, `${name} height ${height}`);
  if (values.previews) writeFileSync(path.join(output, name + ".png"), png);
  return { png, height };
}

/** Require both protocol acknowledgements and a natural exit, with no real deliveries. */
async function smoke() {
  const stages = [];
  const child = spawn(binary, ["--live"], {
    env,
    stdio: ["pipe", "pipe", "inherit"],
    timeout: 9000,
  });
  const t = performance.now();
  const output = createInterface({ input: child.stdout });
  output.on("line", (line) => {
    stages.push(line);
    if (line === "pending") {
      setTimeout(
        () =>
          child.stdin.end(
            JSON.stringify({
              ...cleared,
              kind: "sample",
              duration: "quick",
              subtitle: "Sample · 4 apps · 3 kept",
              placement: "topRight",
            }) + "\n",
          ),
        380,
      );
    }
  });
  child.stdin.write(
    JSON.stringify({
      ...pending,
      title: "Previewing a sample…",
      subtitle: "Your notifications are unchanged",
      placement: "topRight",
    }) + "\n",
  );
  const [code, signal] = await once(child, "exit");
  assert.equal(signal, null);
  assert.equal(code, 0);
  assert.deepEqual(stages, ["pending", "ready"]);
  assert.ok(performance.now() - t >= 2400, "dismissed too early");
  console.log(
    "Live panel updated in place, verified non-key state, and exited.",
  );
}

try {
  if (values.coverage)
    execFileSync(
      path.join(root, "scripts/build-summary.sh"),
      ["--profile", binary],
      { stdio: "inherit" },
    );
  if (values.previews) mkdirSync(output, { recursive: true });
  const cases = {
    cleared: { ...cleared, appearance: "dark" },
    peek: { ...peek, appearance: "light" },
    replay,
    week: { ...week, appearance: "dark" },
    month,
    empty,
    stress,
    private: { ...cleared, rows: [] },
    system: { ...peek, appearance: "system" },
    warning: { ...cleared, warning: "Sample refresh warning." },
    light: { ...cleared, appearance: "light" },
    pending,
  };
  const results = Object.fromEntries(
    Object.entries(cases).map(([name, data]) => [name, render(name, data)]),
  );
  if (values.previews) {
    for (const name of ["cleared", "light", "peek", "week"]) {
      const png = execFileSync(binary, ["--render", "--points"], {
        env,
        input: JSON.stringify(cases[name]),
      });
      assert.equal(png.readUInt32BE(16), 308);
      writeFileSync(path.join(output, name + "-points.png"), png);
    }
  }
  assert.ok(results.empty.height < results.cleared.height);
  assert.ok(results.cleared.height < results.warning.height);
  assert.ok(results.cleared.height < results.week.height);
  assert.ok(results.private.height === results.empty.height);
  assert.notDeepEqual(results.cleared.png, results.light.png);
  assert.notDeepEqual(results.week.png, results.month.png);
  console.log(`Validated ${Object.keys(cases).length} native renders.`);
  const invalid = [
    "{",
    JSON.stringify({ ...empty, rows: Array(9).fill(cleared.rows[0]) }),
    JSON.stringify({ ...empty, title: "" }),
    JSON.stringify({ ...empty, rows: [{ name: "Invalid", count: -1 }] }),
    JSON.stringify({
      ...month,
      series: { ...month.series, points: Array(31).fill(3) },
    }),
    JSON.stringify({ ...empty, placement: "bad" }),
    " ".repeat(65537),
  ];
  for (const input of invalid) {
    const result = spawnSync(binary, ["--render"], {
      input,
      env,
      timeout: 2000,
    });
    assert.equal(result.status, 65);
    assert.equal(result.stdout.length, 0);
  }
  console.log(`Rejected ${invalid.length} invalid payloads.`);
  if (values.live) await smoke();
  if (values.coverage) {
    const profile = path.join(scratch, "summary.profdata");
    const files = readdirSync(scratch)
      .filter((f) => f.endsWith(".profraw"))
      .map((f) => path.join(scratch, f));
    assert.ok(files.length);
    execFileSync("/usr/bin/xcrun", [
      "llvm-profdata",
      "merge",
      "-sparse",
      ...files,
      "-o",
      profile,
    ]);
    const report = execFileSync(
      "/usr/bin/xcrun",
      [
        "llvm-cov",
        "report",
        binary,
        "-instr-profile=" + profile,
        "--show-branch-summary",
      ],
      { encoding: "utf8" },
    );
    console.log(report);
    if (values.live) {
      const summary = JSON.parse(
        execFileSync(
          "/usr/bin/xcrun",
          [
            "llvm-cov",
            "export",
            binary,
            "-summary-only",
            "-instr-profile=" + profile,
          ],
          { encoding: "utf8" },
        ),
      ).data[0].totals;
      assert.ok(summary.lines.percent >= 85);
      if (summary.branches?.count) assert.ok(summary.branches.percent >= 70);
    }
  }
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
