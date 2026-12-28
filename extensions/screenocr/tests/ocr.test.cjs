const path = require("node:path");
const os = require("node:os");
const assert = require("node:assert/strict");
const test = require("node:test");
const { createHost } = require("./helpers.cjs");

const callbackOptions = {
  name: "caller",
  extensionName: "example",
  ownerOrAuthorName: "example",
};
const outputs = (host) =>
  host.calls.filter(([name]) => ["copy", "paste"].includes(name));
const recognized = (text) => JSON.stringify({ status: "recognized", text });
const cancelledPayload = JSON.stringify({ status: "cancelled" });
const noTextPayload = JSON.stringify({ status: "no-text" });
const errorResult = (message) => JSON.stringify({ status: "error", message });

test("Windows preserves Unicode and real Error-prefixed OCR text", async () => {
  const text = "Error: this is real OCR\n日本語";
  const host = createHost({
    stdout: JSON.stringify({ status: "recognized", text }),
  });
  assert.deepEqual(
    await host.load("src/ocr/windows.ts").recognizeWindows("clipboard"),
    { status: "recognized", text },
  );
});

for (const [outcome, expected] of [
  [{ status: "recognized", text: "Result" }, { text: "Result" }],
  [{ status: "no-text" }, { text: null, error: "No text detected" }],
  [{ status: "cancelled" }, { text: null, error: "Recognition cancelled" }],
  [
    { status: "error", message: "No OCR pack" },
    { text: null, error: "No OCR pack" },
  ],
]) {
  test(`callback ${outcome.status} skips ordinary clipboard actions`, async () => {
    const host = createHost({ preferences: { resultAction: "both" } });
    await host
      .load("src/ocr/result.ts")
      .handleRecognitionOutcome(outcome, { callbackOptions });
    assert.deepEqual(host.calls, [["callback", callbackOptions, expected]]);
  });
}

test("failed callback delivery is reported and never retried", async () => {
  const host = createHost({ callbackError: new Error("Caller unavailable") });
  await host
    .load("src/recognize-text.tsx")
    .default({ launchContext: { callbackLaunchOptions: callbackOptions } });
  assert.equal(host.calls.filter(([name]) => name === "callback").length, 1);
  assert.equal(host.calls.filter(([name]) => name === "failure").length, 1);
  assert.deepEqual(outputs(host), []);
});

test("window-close failures reach a callback once without running recognition", async () => {
  const host = createHost({ closeError: new Error("Unable to close") });
  await host
    .load("src/recognize-text.tsx")
    .default({ launchContext: { callbackLaunchOptions: callbackOptions } });
  assert.deepEqual(host.calls, [
    ["close"],
    ["callback", callbackOptions, { text: null, error: "Unable to close" }],
  ]);
});

test("ordinary cancellation has no output or notification", async () => {
  const host = createHost();
  await host
    .load("src/ocr/result.ts")
    .handleRecognitionOutcome({ status: "cancelled" });
  assert.deepEqual(host.calls, []);
});

for (const [action, expected] of [
  ["copy", ["copy"]],
  ["paste", ["paste"]],
  ["both", ["copy", "paste"]],
  [undefined, ["copy"]],
  ["invalid", ["copy"]],
]) {
  test(`ordinary result action ${action} has bounded clipboard effects`, async () => {
    const host = createHost({ preferences: { resultAction: action } });
    await host
      .load("src/ocr/result.ts")
      .handleRecognitionOutcome({ status: "recognized", text: "Text" });
    assert.deepEqual(
      outputs(host).map(([name]) => name),
      expected,
    );
    assert.equal(host.calls.filter(([name]) => name === "toast").length, 1);
  });
}

test("copy-and-paste reports partial failure without claiming success", async () => {
  const host = createHost({
    preferences: { resultAction: "both" },
    pasteError: new Error("Paste denied"),
  });
  await host
    .load("src/ocr/result.ts")
    .handleRecognitionOutcome({ status: "recognized", text: "Text" });
  assert.deepEqual(
    outputs(host).map(([name]) => name),
    ["copy", "paste"],
  );
  assert.equal(
    host.calls.some(([name]) => name === "toast"),
    false,
  );
  assert.equal(
    host.calls.at(-1)[2].title,
    "Text was copied, but could not be pasted",
  );
});

test("failed copy prevents the paste half of copy-and-paste", async () => {
  const host = createHost({
    preferences: { resultAction: "both" },
    copyError: new Error("Busy clipboard"),
  });
  await host
    .load("src/ocr/result.ts")
    .handleRecognitionOutcome({ status: "recognized", text: "Text" });
  assert.deepEqual(
    outputs(host).map(([name]) => name),
    ["copy"],
  );
});

test("disabled notifications suppress result messages without changing clipboard actions", async () => {
  const host = createHost({ preferences: { showToast: false } });
  const { handleRecognitionOutcome } = host.load("src/ocr/result.ts");
  await handleRecognitionOutcome({ status: "recognized", text: "Text" });
  await handleRecognitionOutcome({ status: "no-text" });
  await handleRecognitionOutcome({ status: "error", message: "Failure" });
  assert.deepEqual(host.calls, [["copy", "Text"]]);
});

for (const [entry, mode] of [
  ["src/recognize-text.tsx", "area"],
  ["src/recognize-text-fullscreen.ts", "fullscreen"],
  ["src/recognize-clipboard.ts", "clipboard"],
]) {
  test(`${mode} command invokes Windows without initializing Swift`, async () => {
    const host = createHost();
    await host.load(entry).default({});
    const processCall = host.calls.find(([name]) => name === "process");
    const args = processCall[2];
    assert.equal(args[args.indexOf("-Mode") + 1], mode);
    assert.equal(
      host.imports.some((name) => name.startsWith("swift:")),
      false,
    );
    assert.deepEqual(outputs(host), [["copy", "Example text"]]);
  });
}

test("Windows full-screen capture includes Raycast, then closes it before handling results", async () => {
  const host = createHost({ preferences: { includeRaycast: true } });
  await host.load("src/recognize-text-fullscreen.ts").default();
  const processIndex = host.calls.findIndex(([name]) => name === "process");
  const closeIndex = host.calls.findIndex(([name]) => name === "close");
  const copyIndex = host.calls.findIndex(([name]) => name === "copy");
  assert.ok(processIndex < closeIndex && closeIndex < copyIndex);
});

test("Windows keeps full-screen OCR text when closing Raycast fails", async () => {
  const host = createHost({
    closeError: new Error("Unable to close"),
    preferences: { includeRaycast: true },
  });
  await host.load("src/recognize-text-fullscreen.ts").default();
  assert.deepEqual(outputs(host), [["copy", "Example text"]]);
  assert.equal(host.calls.filter(([name]) => name === "failure").length, 1);
});

test("Windows full-screen capture closes Raycast before capture by default", async () => {
  const host = createHost();
  await host.load("src/recognize-text-fullscreen.ts").default();
  const processIndex = host.calls.findIndex(([name]) => name === "process");
  const closeIndex = host.calls.findIndex(([name]) => name === "close");
  assert.ok(closeIndex < processIndex);
});

for (const [command, invoke] of [
  ["area text recognition", (commands) => commands.recognizeTextCommand({})],
  ["barcode detection", (commands) => commands.detectBarcodeCommand()],
]) {
  test(`macOS ${command} respects a disabled close preference`, async () => {
    const host = createHost({
      platform: "darwin",
      preferences: { closeRaycast: false },
    });
    await invoke(host.load("src/ocr/macos-commands.ts"));
    assert.equal(
      host.calls.some(([name]) => name === "close"),
      false,
    );
  });
}

test("macOS full-screen capture closes Raycast before capture by default", async () => {
  const host = createHost({ platform: "darwin" });
  await host.load("src/ocr/macos-commands.ts").recognizeTextFullscreenCommand();
  const swiftIndex = host.calls.findIndex(([name]) => name === "swift");
  const closeIndex = host.calls.findIndex(([name]) => name === "close");
  assert.ok(closeIndex < swiftIndex);
});

test("macOS full-screen capture closes Raycast after capture when included", async () => {
  const host = createHost({
    platform: "darwin",
    preferences: { includeRaycast: true },
  });
  await host.load("src/ocr/macos-commands.ts").recognizeTextFullscreenCommand();
  const swiftIndex = host.calls.findIndex(([name]) => name === "swift");
  const closeIndex = host.calls.findIndex(([name]) => name === "close");
  const copyIndex = host.calls.findIndex(([name]) => name === "copy");
  assert.ok(swiftIndex < closeIndex && closeIndex < copyIndex);
});

test("macOS keeps full-screen OCR text when closing Raycast fails", async () => {
  const host = createHost({
    closeError: new Error("Unable to close"),
    platform: "darwin",
    preferences: { includeRaycast: true },
  });
  await host.load("src/ocr/macos-commands.ts").recognizeTextFullscreenCommand();
  assert.deepEqual(outputs(host), [["copy", "Example text"]]);
  assert.equal(host.calls.filter(([name]) => name === "failure").length, 1);
});

test("Windows process uses an absolute executable, safe argument array and bounded execution", async () => {
  const host = createHost({
    storage: { WindowsRecognitionLanguage: "ja-JP" },
    preferences: { ignoreLineBreaks: true },
  });
  await host.load("src/ocr/windows.ts").recognizeWindows("area");
  const [, executable, args, settings] = host.calls[0];
  assert.match(
    executable,
    /^[A-Za-z]:\\.*\\WindowsPowerShell\\v1\.0\\powershell\.exe$/,
  );
  for (const arg of ["-NoProfile", "-STA", "-File", "-IgnoreLineBreaks"])
    assert.ok(args.includes(arg));
  assert.equal(args[args.indexOf("-ExecutionPolicy") + 1], "Bypass");
  assert.equal(args[args.indexOf("-Language") + 1], "ja-JP");
  assert.equal(settings.shell, undefined);
  assert.equal(settings.windowsHide, true);
  assert.equal(settings.encoding, "utf8");
  assert.ok(settings.timeout > 0 && settings.timeout <= 300_000);
  assert.ok(settings.maxBuffer > 0 && settings.maxBuffer <= 16 * 1024 * 1024);
});

for (const stdout of [
  "",
  'noise\n{"status":"recognized","text":"secret"}',
  "null",
  "[]",
  '{"status":"recognized","text":""}',
  '{"status":"recognized","text":"  "}',
  '{"status":"recognized","text":"secret","extra":true}',
  '{"status":"no-text","text":"stale"}',
]) {
  test(`Windows rejects invalid helper output ${JSON.stringify(stdout)}`, async () => {
    const host = createHost({ stdout });
    const outcome = await host
      .load("src/ocr/windows.ts")
      .recognizeWindows("clipboard");
    assert.equal(outcome.status, "error");
    assert.equal(outcome.message.includes("secret"), false);
  });
}

for (const [error, stdout, status, message] of [
  [{ code: 2 }, "", "cancelled", undefined],
  [{ code: 3 }, "", "error", /ja-JP.*not installed/],
  [
    { code: 4 },
    '{"status":"error","code":"clipboard-corrupt"}',
    "error",
    /could not be decoded/,
  ],
  [
    { code: 4 },
    '{"status":"error","code":"clipboard-unsupported"}',
    "error",
    /not a supported image/,
  ],
  [
    { code: 4 },
    '{"status":"error","code":"clipboard-busy"}',
    "error",
    /clipboard is busy/,
  ],
  [
    { code: 4 },
    '{"status":"error","code":"__proto__"}',
    "error",
    /supported image/,
  ],
  [
    { code: 4 },
    '{"status":"error","code":"clipboard-too-large"}',
    "error",
    /too large/,
  ],
  [
    { code: 4 },
    '{"status":"error","code":"clipboard-unreadable"}',
    "error",
    /could not be read/,
  ],
  [
    { code: 6 },
    "",
    "error",
    /Another Windows screen capture is already in progress.*cancel it.*try again/,
  ],
  [{ code: "ENOENT" }, "", "error", /PowerShell 5.1/],
  [{ killed: true, signal: "SIGTERM" }, "", "error", /timed out/],
  [
    { code: "ERR_CHILD_PROCESS_STDIO_MAXBUFFER", killed: true },
    "",
    "error",
    /size limit/,
  ],
  [{ code: 5 }, "", "error", /recognition failed/],
]) {
  test(`Windows maps process outcome ${JSON.stringify(error)} safely`, async () => {
    const host = createHost({
      processError: error,
      stdout,
      storage: { WindowsRecognitionLanguage: "ja-JP" },
    });
    const outcome = await host
      .load("src/ocr/windows.ts")
      .recognizeWindows("area");
    assert.equal(outcome.status, status);
    if (message) assert.match(outcome.message, message);
  });
}

test("invalid saved language is rejected before PowerShell instead of falling back", async () => {
  const host = createHost({
    storage: { WindowsRecognitionLanguage: "ja-JP; Write-Output bad" },
  });
  const outcome = await host
    .load("src/ocr/windows.ts")
    .recognizeWindows("area");
  assert.equal(outcome.status, "error");
  assert.equal(host.calls.length, 0);
});

test("Windows language selection and inventory preserve macOS selections", async () => {
  const savedMacLanguages = '[{"value":"fr-FR","title":"French"}]';
  const host = createHost({
    storage: { SelectedLanguages: savedMacLanguages },
    stdout:
      '{"status":"languages","languages":[{"tag":"ja-JP","displayName":"Japanese"}]}',
  });
  const windows = host.load("src/ocr/windows.ts");
  assert.equal(await windows.getWindowsRecognitionLanguage(), "auto");
  assert.deepEqual(await windows.getAvailableWindowsLanguages(), [
    { tag: "ja-JP", displayName: "Japanese" },
  ]);
  await windows.setWindowsRecognitionLanguage("ja-JP");
  assert.equal(await windows.getWindowsRecognitionLanguage(), "ja-JP");
  assert.equal(host.storage.get("SelectedLanguages"), savedMacLanguages);
  await assert.rejects(windows.setWindowsRecognitionLanguage("--invalid"));
});

for (const entry of [
  "src/recognize-text.tsx",
  "src/recognize-text-fullscreen.ts",
  "src/detect-barcode.tsx",
]) {
  test(`${entry} retains macOS copy behavior and never invokes PowerShell`, async () => {
    const mac = createHost({
      platform: "darwin",
      preferences: { resultAction: "both" },
    });
    await mac.load(entry).default({});
    assert.deepEqual(outputs(mac), [["copy", "Example text"]]);
    assert.equal(
      mac.calls.some(([name]) => name === "process"),
      false,
    );
  });
}

test("macOS OCR retains selected languages and the original raw Swift contract", async () => {
  const mac = createHost({
    platform: "darwin",
    storage: { SelectedLanguages: '[{"title":"French","value":"fr-FR"}]' },
    swiftResult: recognized("Known text"),
  });
  await mac
    .load("src/recognize-text.tsx")
    .default({ launchContext: { callbackLaunchOptions: callbackOptions } });
  const [capture, recognition] = mac.calls.filter(([name]) => name === "swift");
  assert.deepEqual(capture.slice(1), ["captureImage", [false, false, true]]);
  assert.equal(recognition[1], "recognizeCapture");
  assert.equal(recognition[2][0], "6F9619FF-8B86-4D01-B42D-00CF4FC964FF");
  assert.deepEqual(recognition[2][5], ["fr-FR", "en-US"]);
  assert.deepEqual(outputs(mac), []);
  assert.deepEqual(
    mac.calls.find(([name]) => name === "callback"),
    ["callback", callbackOptions, { text: "Known text" }],
  );
});

test("macOS OCR shows progress only after the capture, then the result", async () => {
  const mac = createHost({ platform: "darwin" });
  await mac.load("src/recognize-text.tsx").default({});
  assert.deepEqual(
    mac.calls.map(([name, detail]) =>
      name === "swift" ? detail : name === "toast" ? detail.style : name,
    ),
    [
      "close",
      "captureImage",
      "animated",
      "recognizeCapture",
      "toast-hide",
      "rm",
      "copy",
      "success",
    ],
  );
});

test("macOS OCR reports a failed capture and stays silent when cancelled", async () => {
  for (const [result, failures] of [
    [{ status: "error", message: "could not create image" }, 1],
    [{ status: "cancelled" }, 0],
  ]) {
    const mac = createHost({
      platform: "darwin",
      swiftResults: { captureImage: JSON.stringify(result) },
    });
    await mac.load("src/recognize-text.tsx").default({});
    assert.deepEqual(swiftCalls(mac), ["captureImage"]);
    assert.deepEqual(outputs(mac), []);
    assert.equal(
      mac.calls.filter(([name]) => name === "failure").length,
      failures,
    );
    assert.equal(
      mac.calls.some(([name]) => name === "toast"),
      false,
    );
  }
});

test("macOS OCR deletes the capture when the helper fails to start", async () => {
  const mac = createHost({
    platform: "darwin",
    swiftErrors: { recognizeCapture: new Error("spawn failed") },
  });
  await mac.load("src/recognize-text.tsx").default({});
  assert.deepEqual(
    mac.calls.filter(([name]) => name === "rm"),
    [
      [
        "rm",
        path.join(
          os.tmpdir(),
          "screenocr-capture-6F9619FF-8B86-4D01-B42D-00CF4FC964FF.png",
        ),
      ],
    ],
  );
  assert.equal(mac.calls.filter(([name]) => name === "failure").length, 1);
});

test("macOS OCR rejects a malformed capture id without deleting anything", async () => {
  const mac = createHost({
    platform: "darwin",
    swiftResults: {
      captureImage: JSON.stringify({
        status: "captured",
        id: "invalid/../unrelated",
      }),
    },
  });
  await mac.load("src/recognize-text.tsx").default({});
  assert.deepEqual(swiftCalls(mac), ["captureImage"]);
  assert.equal(
    mac.calls.some(([name]) => name === "rm"),
    false,
  );
  assert.equal(mac.calls.filter(([name]) => name === "failure").length, 1);
});

const swiftCalls = (host) =>
  host.calls.filter(([name]) => name === "swift").map(([, name]) => name);

test("clipboard command recognizes on macOS and copies by default", async () => {
  const mac = createHost({
    platform: "darwin",
    storage: { SelectedLanguages: '[{"title":"French","value":"fr-FR"}]' },
    swiftResult: recognized("Clipboard text"),
  });
  await mac.load("src/recognize-clipboard.ts").default();
  assert.deepEqual(outputs(mac), [["copy", "Clipboard text"]]);
  assert.deepEqual(swiftCalls(mac), ["recognizeClipboard"]);
  const swift = mac.calls.find(([name]) => name === "swift");
  assert.deepEqual(swift[2][4], ["fr-FR", "en-US"]);
  assert.equal(
    mac.calls.some(([name]) => name === "process"),
    false,
  );
});

test("clipboard command shows animated progress then the result toast", async () => {
  const mac = createHost({
    platform: "darwin",
    swiftResult: recognized("Clipboard text"),
  });
  await mac.load("src/recognize-clipboard.ts").default();
  const toasts = mac.calls
    .filter(([name]) => name === "toast")
    .map(([, value]) => value);
  assert.deepEqual(toasts, [
    { style: "animated", title: "Recognizing…" },
    { style: "success", title: "Copied text to clipboard" },
  ]);
  assert.equal(mac.calls.filter(([name]) => name === "toast-hide").length, 1);
  assert.equal(
    mac.calls.findIndex(([name]) => name === "toast-hide") <
      mac.calls.findIndex(([name]) => name === "copy"),
    true,
  );
});

test("clipboard progress toast is skipped when toasts are disabled", async () => {
  const mac = createHost({
    platform: "darwin",
    preferences: { showToast: false },
    swiftResult: recognized("Clipboard text"),
  });
  await mac.load("src/recognize-clipboard.ts").default();
  assert.equal(
    mac.calls.some(([name]) => name === "toast"),
    false,
  );
  assert.deepEqual(outputs(mac), [["copy", "Clipboard text"]]);
});

test("clipboard recognition waits for a slow helper instead of timing out", async () => {
  const mac = createHost({
    platform: "darwin",
    swiftDelayMs: 50,
    swiftResult: recognized("Slow text"),
  });
  const module = mac.load("src/ocr/macos.ts");

  const outcome = await module.recognizeClipboard();
  assert.deepEqual(outcome, { status: "recognized", text: "Slow text" });
});

test("clipboard paste-restore snapshots, pastes, then restores the clipboard", async () => {
  const mac = createHost({
    platform: "darwin",
    preferences: { clipboardResultAction: "paste-restore" },
    swiftResult: recognized("Clipboard text"),
  });
  await mac.load("src/recognize-clipboard.ts").default();
  assert.deepEqual(outputs(mac), [["paste", "Clipboard text"]]);
  assert.deepEqual(
    mac.calls
      .filter(([name]) => ["swift", "paste"].includes(name))
      .map(([name, detail]) => (name === "swift" ? detail : name)),
    [
      "recognizeClipboard",
      "snapshotClipboard",
      "paste",
      "clipboardChangeCount",
      "restoreClipboard",
    ],
  );
  assert.deepEqual(
    mac.calls.find(([, name]) => name === "restoreClipboard")[2],
    ["snapshot-id", 1],
  );
});

test("clipboard paste-restore does not paste when the snapshot fails", async () => {
  const mac = createHost({
    platform: "darwin",
    preferences: { clipboardResultAction: "paste-restore" },
    swiftResults: {
      recognizeClipboard: recognized("Text"),
      snapshotClipboard: errorResult("disk full"),
    },
  });
  await mac.load("src/recognize-clipboard.ts").default();
  assert.deepEqual(outputs(mac), []);
  assert.equal(
    mac.calls.some(([name]) => name === "failure"),
    true,
  );
  assert.equal(swiftCalls(mac).includes("restoreClipboard"), false);
});

test("clipboard paste-restore restores the clipboard when pasting fails", async () => {
  const mac = createHost({
    platform: "darwin",
    preferences: { clipboardResultAction: "paste-restore" },
    pasteError: new Error("No app"),
    swiftResults: { recognizeClipboard: recognized("Text") },
  });
  await mac.load("src/recognize-clipboard.ts").default();
  assert.equal(swiftCalls(mac).at(-1), "restoreClipboard");
  assert.equal(
    mac.calls.some(([name]) => name === "failure"),
    true,
  );
});

test("clipboard command returns macOS results to a callback without pasting", async () => {
  const mac = createHost({
    platform: "darwin",
    preferences: { clipboardResultAction: "paste-restore" },
    swiftResult: recognized("Clipboard text"),
  });
  await mac
    .load("src/recognize-clipboard.ts")
    .default({ launchContext: { callbackLaunchOptions: callbackOptions } });
  assert.deepEqual(outputs(mac), []);
  assert.deepEqual(swiftCalls(mac), ["recognizeClipboard"]);
  assert.equal(
    mac.calls.some(([name]) => name === "toast"),
    false,
  );
  assert.deepEqual(
    mac.calls.find(([name]) => name === "callback"),
    ["callback", callbackOptions, { text: "Clipboard text" }],
  );
});

for (const [swiftResult, entry] of [
  [cancelledPayload, "src/recognize-text.tsx"],
  [cancelledPayload, "src/recognize-text-fullscreen.ts"],
  [cancelledPayload, "src/detect-barcode.tsx"],
]) {
  test(`${entry} treats a cancelled macOS capture silently`, async () => {
    const mac = createHost({
      platform: "darwin",
      swiftResults: { captureImage: swiftResult, detectBarcode: swiftResult },
    });
    await mac.load(entry).default({});
    assert.deepEqual(
      mac.calls.filter(([name]) => name !== "swift" && name !== "close"),
      [],
    );
  });
}

test("macOS Swift errors are failures and never copied as text", async () => {
  const mac = createHost({
    platform: "darwin",
    swiftResult: errorResult("failed to capture image"),
  });
  await mac.load("src/recognize-text.tsx").default({});
  assert.deepEqual(outputs(mac), []);
  assert.equal(
    mac.calls.find(([name]) => name === "failure")[1],
    "failed to capture image",
  );
});

test("macOS cancellation reaches a callback as cancelled", async () => {
  const mac = createHost({
    platform: "darwin",
    swiftResult: cancelledPayload,
  });
  await mac
    .load("src/recognize-text.tsx")
    .default({ launchContext: { callbackLaunchOptions: callbackOptions } });
  assert.deepEqual(
    mac.calls.find(([name]) => name === "callback"),
    [
      "callback",
      callbackOptions,
      { text: null, error: "Recognition cancelled" },
    ],
  );
});

test("macOS barcode no-text keeps its own title", async () => {
  const mac = createHost({ platform: "darwin", swiftResult: noTextPayload });
  await mac.load("src/detect-barcode.tsx").default();
  assert.deepEqual(outputs(mac), []);
  assert.equal(
    mac.calls.find(([name]) => name === "failure")[1],
    "No barcodes or QR codes detected",
  );
});

test("parseSwiftResult maps Swift payloads to outcomes", () => {
  const { parseSwiftResult } = createHost().load("src/ocr/swift-result.ts");
  assert.deepEqual(parseSwiftResult(recognized("Hello\\nError: inside")), {
    status: "recognized",
    text: "Hello\\nError: inside",
  });
  assert.deepEqual(parseSwiftResult(recognized("Error: connection refused")), {
    status: "recognized",
    text: "Error: connection refused",
  });
  assert.deepEqual(parseSwiftResult(cancelledPayload), { status: "cancelled" });
  assert.deepEqual(parseSwiftResult(noTextPayload), { status: "no-text" });
  assert.deepEqual(parseSwiftResult(errorResult("boom")), {
    status: "error",
    message: "boom",
  });
  for (const invalid of [
    undefined,
    "",
    "  \\n ",
    "plain text",
    "null",
    "[]",
    '"recognized"',
    '{"status":"recognized","text":""}',
    '{"status":"recognized","text":"  "}',
    '{"status":"recognized","text":"x","extra":true}',
    '{"status":"unknown"}',
    '{"status":"no-text","text":"stale"}',
    '{"status":"error","message":""}',
    '{"message":"boom","status":"error","extra":1}',
  ]) {
    const outcome = parseSwiftResult(invalid);
    assert.equal(outcome.status, "error");
    assert.equal(typeof outcome.message, "string");
  }
});

test("parseSnapshotId, parseRestoreResult and parseClipboardChangeCount validate payloads", () => {
  const parser = createHost().load("src/ocr/swift-result.ts");
  assert.equal(
    parser.parseSnapshotId(JSON.stringify({ status: "snapshot", id: "x" })),
    "x",
  );
  assert.throws(
    () => parser.parseSnapshotId(errorResult("no snapshot")),
    /no snapshot/,
  );
  assert.equal(
    parser.parseRestoreResult(JSON.stringify({ status: "restored" })),
    "restored",
  );
  assert.equal(
    parser.parseRestoreResult(JSON.stringify({ status: "skipped" })),
    "skipped",
  );
  assert.throws(() => parser.parseRestoreResult("not json"));
  assert.equal(
    parser.parseClipboardChangeCount(
      JSON.stringify({ status: "count", count: 7 }),
    ),
    7,
  );
  assert.equal(
    parser.parseClipboardChangeCount(
      JSON.stringify({ status: "count", count: -1 }),
    ),
    undefined,
  );
  assert.equal(parser.parseClipboardChangeCount(undefined), undefined);
});

test("clipboard paste-restore keeps a newer copy instead of restoring over it", async () => {
  const mac = createHost({
    platform: "darwin",
    preferences: { clipboardResultAction: "paste-restore" },
    swiftResults: {
      recognizeClipboard: recognized("Clipboard text"),
      restoreClipboard: JSON.stringify({ status: "skipped" }),
    },
  });
  await mac.load("src/recognize-clipboard.ts").default();
  assert.deepEqual(outputs(mac), [["paste", "Clipboard text"]]);
  assert.equal(
    mac.calls.some(([name]) => name === "failure"),
    false,
  );
});

test("barcode reports macOS limitation on Windows without loading Swift", async () => {
  const win = createHost();
  await win.load("src/detect-barcode.tsx").default();
  assert.deepEqual(outputs(win), []);
  assert.equal(
    win.imports.some((name) => name.startsWith("swift:")),
    false,
  );
  assert.match(win.calls.at(-1)[1], /only on macOS/);
});
