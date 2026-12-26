const assert = require("node:assert/strict");
const Module = require("node:module");
const { promisify } = require("node:util");

const removed = {
  outcome: "request-accepted",
  completion: "confirmed-removed",
  reason: "Removed.",
  models: ["USB 磁盘"],
  targetDeviceId: "USB\\VID_1",
  requestStartedAt: "2026-12-22T00:00:00.0000000+08:00",
  requestCode: 0,
  vetoType: null,
};
const denied = {
  ...removed,
  outcome: "failed",
  completion: "unverified",
  reason: "Windows blocked ejection.",
  requestCode: 0x17,
  vetoType: 6,
};
const skipped = {
  ...removed,
  outcome: "skipped",
  completion: "unverified",
  reason: "Ejecting may affect other devices.",
  requestCode: null,
  requestStartedAt: null,
};
const report = {
  schemaVersion: 1,
  status: "completed",
  error: null,
  results: [removed],
};

async function main() {
  const messages = [];
  const logs = [];
  let stdout;
  const api = {
    environment: { assetsPath: "mock assets" },
    showHUD: async (title) => {
      messages.push(title);
    },
  };
  const execFile = () => {
    throw new Error("Expected async execution");
  };
  execFile[promisify.custom] = async (file, args, options) => {
    assert.equal(file, "powershell.exe");
    assert.equal(args.at(-1), "mock assets\\eject.ps1");
    assert.equal(options.windowsHide, true);
    assert.equal(options.encoding, "utf8");
    return { stdout };
  };
  const load = Module._load;
  const log = console.log;
  const platform = Object.getOwnPropertyDescriptor(process, "platform");
  try {
    Module._load = function (request, parent, isMain) {
      if (request === "@raycast/api") return api;
      if (request === "node:child_process") return { execFile };
      return load.call(this, request, parent, isMain);
    };
    Object.defineProperty(process, "platform", { value: "win32" });
    console.log = (line) => logs.push(JSON.parse(line));
    const command = require("../.verification/compiled/index.js").default;
    async function check(input, expected) {
      logs.length = 0;
      messages.length = 0;
      stdout = typeof input === "string" ? input : JSON.stringify(input);
      await command();
      assert.deepEqual(messages, [expected]);
    }
    await check(
      {
        ...report,
        before: [1],
        after: [],
        results: [{ ...removed, events: [1], volumes: [2] }],
      },
      "1 ejected",
    );
    assert.deepEqual(logs, [
      { status: "completed", error: null, results: [removed] },
    ]);
    await check(
      { ...report, status: "no-target", results: [] },
      "No USB drives or SD cards to eject",
    );
    await check(
      { ...report, status: "error", error: "设备查询失败", results: [] },
      "Could not check connected drives",
    );
    await check(
      { ...report, results: [denied] },
      "1 failed. Close apps using the drive and retry.",
    );
    assert.deepEqual(logs[0].results, [denied]);
    for (const vetoType of [2, 3, 4, 5]) {
      await check(
        {
          ...report,
          results: [{ ...denied, reason: "Device is in use.", vetoType }],
        },
        "1 failed. Close apps using the drive and retry.",
      );
    }
    await check(
      { ...report, results: [{ ...denied, vetoType: 7 }] },
      "1 failed. Windows blocked ejection.",
    );
    await check(
      {
        ...report,
        results: [
          {
            ...denied,
            reason: "SD card error (5).",
            requestCode: 5,
            vetoType: null,
          },
        ],
      },
      "1 failed. SD card error (5).",
    );
    await check(
      { ...report, results: [removed, denied] },
      "1 ejected, 1 failed. Windows blocked ejection. Close apps using the drive and retry.",
    );
    await check(
      { ...report, results: [removed, denied, skipped] },
      "1 ejected, 1 skipped, 1 failed. Windows blocked ejection. Ejecting may affect other devices.",
    );
    assert.deepEqual(logs[0].results, [removed, denied, skipped]);
    await check(
      { ...report, results: [{ ...removed, requestStartedAt: undefined }] },
      "1 ejected",
    );
    assert.equal(logs[0].results[0].requestStartedAt, null);
    for (const completion of ["still-present", "unverified"]) {
      await check(
        { ...report, results: [{ ...removed, completion }] },
        "1 unconfirmed",
      );
    }
    for (const invalid of [
      "invalid JSON",
      { ...report, schemaVersion: 2 },
      { ...report, status: "no-target" },
      { ...report, results: [] },
      { ...report, results: [{ ...removed, requestCode: 5 }] },
      { ...report, results: [{ ...denied, completion: "confirmed-removed" }] },
      { ...report, results: [{ ...removed, reason: { raw: "invalid" } }] },
    ]) {
      await check(invalid, "Could not verify ejection results");
      assert.deepEqual(logs, []);
    }
  } finally {
    Module._load = load;
    Object.defineProperty(process, "platform", platform);
    console.log = log;
  }
  console.log("Mock Raycast HUD and evidence checks passed.");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
