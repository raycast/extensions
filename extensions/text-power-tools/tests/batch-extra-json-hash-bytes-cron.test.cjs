const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");
const { pathToFileURL } = require("node:url");

const { DEFAULT_SETTINGS } = require("../src/lib/types.ts");
const { runDefinition } = require("../src/lib/execute.ts");
const { stripNonPersistableParams } = require("../src/lib/stickyParams.ts");
const { jsonTransformCommand } = require("../src/lib/registry/convert/jsonTransform.ts");
const { base64Command } = require("../src/lib/registry/encode/base64.ts");
const { hashTextCommand } = require("../src/lib/registry/encode/hashText.ts");
const { humanizeCommand } = require("../src/lib/registry/convert/humanize.ts");

function run(def, input, params = {}) {
  return runDefinition(def, {
    input,
    clipboard: "",
    params,
    settings: { ...DEFAULT_SETTINGS },
  });
}

function assertParamInlineFalse(def, names) {
  for (const name of names) {
    const param = def.parameters.find((p) => p.name === name);
    assert.ok(param, `missing param "${name}" on ${def.id}`);
    assert.equal(param.inline, false, `param "${name}" on ${def.id} must have inline: false`);
  }
}

test("Wave A2 metadata: inline: false and stickyParams strips expectedHash", () => {
  assertParamInlineFalse(jsonTransformCommand, ["renameRules", "keySeparator"]);
  assertParamInlineFalse(base64Command, ["mode"]);
  assertParamInlineFalse(humanizeCommand, ["fromByteUnit", "toByteUnit", "referenceDate", "timezone", "runCount"]);

  const stripped = stripNonPersistableParams("textPowerTools.hashText", {
    algorithm: "sha256",
    expectedHash: "abc123",
  });
  assert.deepEqual(stripped, { algorithm: "sha256" });
});

test("B09-PATTERN: renameKeys supports * and ** wildcard rules with collision detection", () => {
  const input = JSON.stringify({
    user_id: 1,
    profile: { user_id: 2, keep_me: true },
    articles: [{ createdAt: "2026-01-01", title: "A" }],
  });
  const res = run(jsonTransformCommand, input, {
    mode: "renameKeys",
    renameRules: "**.user_id -> **.userID\narticles.createdAt -> articles.creation_time",
  });
  assert.deepEqual(JSON.parse(res.output), {
    userID: 1,
    profile: { userID: 2, keep_me: true },
    articles: [{ creation_time: "2026-01-01", title: "A" }],
  });

  // Single-segment wildcard *
  const starRes = run(jsonTransformCommand, '{"a":{"old":1},"b":{"old":2},"old":3}', {
    mode: "renameKeys",
    renameRules: "*.old -> *.new",
  });
  assert.deepEqual(JSON.parse(starRes.output), { a: { new: 1 }, b: { new: 2 }, old: 3 });

  // Collision detected BEFORE overwrite
  assert.throws(
    () =>
      run(jsonTransformCommand, '{"user_id":1,"userID":2}', {
        mode: "renameKeys",
        renameRules: "**.user_id -> **.userID",
      }),
    /collision/i,
  );
});

test("JSON-FLAT-KEYS: extractKeys includes intermediate parent paths and custom separator", () => {
  const input = '{"name":"a","jobs":{"developer":{"salary":3400}}}';
  const lines = run(jsonTransformCommand, input, { mode: "extractKeys" });
  assert.equal(lines.output, "name\njobs\njobs.developer\njobs.developer.salary");

  const csv = run(jsonTransformCommand, input, { mode: "extractKeys", keySeparator: ", " });
  assert.equal(csv.output, "name, jobs, jobs.developer, jobs.developer.salary");
});

test("IMG-URI: imageToDataUri converts local image files (quotes & file://) and validates", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tpt-img-"));
  try {
    const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const pngPath = path.join(dir, "tiny.png");
    const svgPath = path.join(dir, "icon.svg");
    const txtPath = path.join(dir, "note.txt");
    fs.writeFileSync(pngPath, pngBytes);
    fs.writeFileSync(svgPath, '<svg xmlns="http://www.w3.org/2000/svg"></svg>');
    fs.writeFileSync(txtPath, "hello");

    const single = run(base64Command, `"${pngPath}"`, { mode: "imageToDataUri" });
    assert.equal(single.output, `data:image/png;base64,${pngBytes.toString("base64")}`);

    const multi = run(base64Command, `${pathToFileURL(svgPath).href}\n${pngPath}`, { mode: "imageToDataUri" });
    const outLines = multi.output.split("\n");
    assert.equal(outLines.length, 2);
    assert.ok(outLines[0].startsWith("data:image/svg+xml;base64,"));
    assert.equal(outLines[1], `data:image/png;base64,${pngBytes.toString("base64")}`);

    assert.throws(() => run(base64Command, txtPath, { mode: "imageToDataUri" }), /unsupported image/i);
    assert.throws(() => run(base64Command, path.join(dir, "missing.png"), { mode: "imageToDataUri" }), /not found/i);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("FILE-HASH: hashes raw bytes of local file(s) and supports A63 expectedHash", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tpt-hash-"));
  try {
    const payload = Buffer.from([0x00, 0xff, 0x41, 0x42, 0x0a]);
    const fileA = path.join(dir, "a.bin");
    const fileB = path.join(dir, "b.bin");
    fs.writeFileSync(fileA, payload);
    fs.writeFileSync(fileB, "hello");

    const expectedSha256 = crypto.createHash("sha256").update(payload).digest("hex");
    const res = run(hashTextCommand, pathToFileURL(fileA).href, {
      algorithm: "sha256",
      mode: "file",
      outputFormat: "hexLower",
      expectedHash: `  ${expectedSha256.toUpperCase()}  `,
    });
    assert.equal(res.output, expectedSha256);
    assert.match(res.message, /MATCH/i);

    const multi = run(hashTextCommand, `"${fileA}"\n"${fileB}"`, {
      algorithm: "md5",
      mode: "file",
      outputFormat: "hexUpper",
    });
    assert.deepEqual(multi.output.split("\n"), [
      crypto.createHash("md5").update(payload).digest("hex").toUpperCase(),
      crypto.createHash("md5").update("hello").digest("hex").toUpperCase(),
    ]);

    assert.throws(() => run(hashTextCommand, path.join(dir, "missing.bin"), { mode: "file" }), /not found/i);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("BYTE-CONV: convertBytes supports bits, bytes, SI (1000^n), and IEC (1024^n)", () => {
  assert.equal(
    run(humanizeCommand, "1", { mode: "convertBytes", fromByteUnit: "bytes", toByteUnit: "bits" }).output,
    "8 bits",
  );
  assert.equal(
    run(humanizeCommand, "16 bits", { mode: "convertBytes", fromByteUnit: "MB", toByteUnit: "bytes" }).output,
    "2 bytes",
  );
  assert.equal(
    run(humanizeCommand, "1024 KiB\n1000 KB", { mode: "convertBytes", fromByteUnit: "auto", toByteUnit: "MiB", decimals: "4" }).output,
    "1 MiB\n0.9537 MiB",
  );
  assert.equal(
    run(humanizeCommand, "1", { mode: "convertBytes", fromByteUnit: "GB", toByteUnit: "MB" }).output,
    "1000 MB",
  );
});

test("B17: cronNextRuns computes next N runs in timezone with DST safety", () => {
  const utcRes = run(humanizeCommand, "*/15 9-10 * * 1-5", {
    mode: "cronNextRuns",
    referenceDate: "2026-12-28T08:50:00Z", // Monday
    timezone: "UTC",
    runCount: "4",
  });
  assert.deepEqual(utcRes.output.split("\n"), [
    "2026-12-28 09:00 (UTC)",
    "2026-12-28 09:15 (UTC)",
    "2026-12-28 09:30 (UTC)",
    "2026-12-28 09:45 (UTC)",
  ]);
  assert.match(utcRes.message, /no cron job created/i);

  // Midnight across US spring-forward DST day (2026-03-08) must not skip 00:00 on 2026-03-09
  const dstRes = run(humanizeCommand, "0 0 * * *", {
    mode: "cronNextRuns",
    referenceDate: "2026-03-08T04:00:00Z",
    timezone: "America/New_York",
    runCount: "2",
  });
  assert.deepEqual(dstRes.output.split("\n"), [
    "2026-03-08 00:00 (America/New_York)",
    "2026-03-09 00:00 (America/New_York)",
  ]);

  assert.throws(
    () => run(humanizeCommand, "0 0 * * *", { mode: "cronNextRuns", timezone: "Invalid/Zone" }),
    /Invalid timezone/i,
  );
});
