const test = require("node:test");
const assert = require("node:assert/strict");

const { DEFAULT_SETTINGS } = require("../src/lib/types.ts");
const { runDefinition } = require("../src/lib/execute.ts");
const { jsonTransformCommand } = require("../src/lib/registry/convert/jsonTransform.ts");
const { convertDataTypesCommand } = require("../src/lib/registry/convert/convertDataTypes.ts");
const { parseLogsCommand } = require("../src/lib/registry/extract/parseLogs.ts");

function run(def, input, params = {}, settings = {}) {
  return runDefinition(def, {
    input,
    clipboard: "",
    params,
    settings: { ...DEFAULT_SETTINGS, ...settings },
  });
}

// ---------------------------------------------------------------------------
// Phase 7: JSON Path Extraction (jsonTransform mode="extractPath")
// ---------------------------------------------------------------------------

test("jsonTransform extractPath: dot keys, wildcard, root wildcard, index, quoted keys", () => {
  const doc = JSON.stringify({
    users: [
      { id: 1, name: "Alice", meta: { role: "admin" }, "a.b": "dot-val" },
      { id: 2, name: "Bob", meta: { role: "user" }, "a.b": "dot-val-2" },
    ],
  });

  assert.equal(
    run(jsonTransformCommand, doc, { mode: "extractPath", path: "users[*].id" }).output,
    "1\n2",
  );
  assert.equal(
    run(jsonTransformCommand, doc, { mode: "extractPath", path: "$.users[*].meta.role" }).output,
    "admin\nuser",
  );
  assert.equal(
    run(jsonTransformCommand, doc, { mode: "extractPath", path: 'users[*]["a.b"]' }).output,
    "dot-val\ndot-val-2",
  );
  assert.equal(
    run(jsonTransformCommand, doc, { mode: "extractPath", path: "users[1].name" }).output,
    "Bob",
  );
  assert.equal(
    run(jsonTransformCommand, JSON.stringify([{ k: "x" }, { k: "y" }]), { mode: "extractPath", path: "[*].k" }).output,
    "x\ny",
  );
  assert.equal(
    run(jsonTransformCommand, JSON.stringify([{ a: 1 }, { a: 2 }]), { mode: "extractPath", path: "[*]" }).output,
    '{"a":1}\n{"a":2}',
  );
});

test("jsonTransform extractPath: skip vs strict missing behavior and 1-based index", () => {
  const doc = JSON.stringify({
    users: [{ id: 1 }, { name: "no-id" }, { id: 3 }],
  });

  const skipped = run(jsonTransformCommand, doc, {
    mode: "extractPath",
    path: "users[*].id",
    missingBehavior: "skip",
  });
  assert.equal(skipped.output, "1\n3");
  assert.match(skipped.warning, /Skipped 1 missing value/);

  assert.throws(
    () =>
      run(jsonTransformCommand, doc, {
        mode: "extractPath",
        path: "users[*].id",
        missingBehavior: "strict",
      }),
    /element 2/,
  );

  assert.equal(jsonTransformCommand.parameters.find((p) => p.name === "path").inline, false);
  assert.equal(jsonTransformCommand.parameters.find((p) => p.name === "missingBehavior").inline, false);
});

test("jsonTransform extractPath: rejects unsupported and malformed syntax", () => {
  const doc = '{"a":1}';
  assert.throws(() => run(jsonTransformCommand, doc, { mode: "extractPath", path: "" }), /empty/i);
  assert.throws(() => run(jsonTransformCommand, doc, { mode: "extractPath", path: "$..a" }), /recursive descent/i);
  assert.throws(() => run(jsonTransformCommand, doc, { mode: "extractPath", path: "users[?(@.id==1)]" }), /filter/i);
  assert.throws(() => run(jsonTransformCommand, doc, { mode: "extractPath", path: "users[" }), /unclosed/i);
  assert.throws(() => run(jsonTransformCommand, doc, { mode: "extractPath", path: "users[]" }), /empty brackets/i);
  assert.throws(() => run(jsonTransformCommand, doc, { mode: "extractPath", path: "users[-1]" }), /non-negative/i);
  assert.throws(() => run(jsonTransformCommand, doc, { mode: "extractPath", path: "users[0:2]" }), /slice/i);
  assert.throws(() => run(jsonTransformCommand, doc, { mode: "extractPath", path: ".a" }), /leading dot/i);
  assert.throws(() => run(jsonTransformCommand, doc, { mode: "extractPath", path: "a." }), /trailing dot/i);
});

// ---------------------------------------------------------------------------
// Phase 7: Log Parser (parseLogs)
// ---------------------------------------------------------------------------

test("parseLogs: metadata and JSONL skip/strict modes", () => {
  assert.equal(parseLogsCommand.id, "textPowerTools.parseLogs");
  assert.equal(parseLogsCommand.cliName, "cmd-parse-logs");
  assert.equal(parseLogsCommand.title, "Parse Logs (JSONL / KV)");
  assert.equal(parseLogsCommand.category, "Extract");
  assert.equal(parseLogsCommand.lineBased, false);

  const jsonl = [
    '{"ts":"2025-01-01","level":"INFO","msg":"started"}',
    "{invalid json line",
    '{"ts":"2025-01-02","level":"ERROR","msg":"failed"}',
  ].join("\n");

  const skipped = run(parseLogsCommand, jsonl, {
    format: "auto",
    fields: "level,msg",
    outputFormat: "lines",
    onError: "skip",
  });
  assert.equal(skipped.output, "level=INFO msg=started\nlevel=ERROR msg=failed");
  assert.match(skipped.warning, /line 2/i);

  assert.throws(
    () => run(parseLogsCommand, jsonl, { format: "jsonl", onError: "strict" }),
    /line 2/i,
  );
});

test("parseLogs: KV format with quotes, table and json output", () => {
  const kv = [
    'ts=10:00 level=INFO msg="hello world" note=\'it\\\'s ok\'',
    'ts=10:01 level=WARN msg="disk almost full"',
  ].join("\n");

  const table = run(parseLogsCommand, kv, {
    format: "kv",
    fields: "ts,level,msg",
    outputFormat: "table",
    onError: "strict",
  });
  assert.equal(
    table.output,
    [
      "| ts | level | msg |",
      "| --- | --- | --- |",
      "| 10:00 | INFO | hello world |",
      "| 10:01 | WARN | disk almost full |",
    ].join("\n"),
  );

  const jsonOut = run(parseLogsCommand, kv, {
    format: "auto",
    fields: "msg",
    outputFormat: "json",
    onError: "strict",
  });
  assert.deepEqual(JSON.parse(jsonOut.output), [
    { msg: "hello world" },
    { msg: "disk almost full" },
  ]);

  const singleFieldLines = run(parseLogsCommand, kv, {
    format: "kv",
    fields: "level",
    outputFormat: "lines",
  });
  assert.equal(singleFieldLines.output, "INFO\nWARN");
});

// ---------------------------------------------------------------------------
// Phase 7: Data Type Converter (convertDataTypes)
// ---------------------------------------------------------------------------

test("convertDataTypes: metadata and CSV conversion with null/missing/empty distinctions", () => {
  assert.equal(convertDataTypesCommand.id, "textPowerTools.convertDataTypes");
  assert.equal(convertDataTypesCommand.cliName, "cmd-convert-data-types");
  assert.equal(convertDataTypesCommand.title, "Convert Data Types");
  assert.equal(convertDataTypesCommand.category, "Convert");
  assert.equal(convertDataTypesCommand.lineBased, false);

  const csv = [
    "name,age,active,joined,code",
    "Alice,30,true,2025-01-10,007",
    "Bob,42,false,2025-02-01,008",
  ].join("\n");

  const res = run(convertDataTypesCommand, csv, {
    inputFormat: "auto",
    schema: "age:number,active:boolean,joined:date,code:string",
    onError: "strict",
  });
  assert.deepEqual(JSON.parse(res.output), [
    { name: "Alice", age: 30, active: true, joined: "2025-01-10T00:00:00.000Z", code: "007" },
    { name: "Bob", age: 42, active: false, joined: "2025-02-01T00:00:00.000Z", code: "008" },
  ]);
});

test("convertDataTypes: distinguishes null, missing field, false, and empty string", () => {
  const json = JSON.stringify([
    { id: 1, active: false, score: null },
    { id: 2, score: "" },
    { id: 3 },
  ]);

  const res = run(convertDataTypesCommand, json, {
    inputFormat: "json",
    schema: "active:boolean,score:number",
    onError: "keep",
  });
  const parsed = JSON.parse(res.output);
  assert.equal(parsed[0].active, false);
  assert.equal(parsed[0].score, null);
  assert.equal(Object.prototype.hasOwnProperty.call(parsed[1], "active"), false);
  assert.equal(parsed[1].score, "");
  assert.equal(Object.prototype.hasOwnProperty.call(parsed[2], "active"), false);
  assert.equal(Object.prototype.hasOwnProperty.call(parsed[2], "score"), false);
  assert.match(res.warning, /empty string/i);

  assert.throws(
    () =>
      run(convertDataTypesCommand, json, {
        inputFormat: "json",
        schema: "score:number",
        onError: "strict",
      }),
    /empty string/i,
  );
});

test("convertDataTypes: detects unsafe integer precision loss in strings and raw JSON", () => {
  const bigStrJson = JSON.stringify([{ id: "9007199254740993" }]);
  assert.throws(
    () =>
      run(convertDataTypesCommand, bigStrJson, {
        inputFormat: "json",
        schema: "id:number",
        onError: "strict",
      }),
    /precision/i,
  );

  const bigStrKeep = run(convertDataTypesCommand, bigStrJson, {
    inputFormat: "json",
    schema: "id:number",
    onError: "keep",
  });
  assert.equal(JSON.parse(bigStrKeep.output)[0].id, "9007199254740993");
  assert.match(bigStrKeep.warning, /precision/i);

  const rawBigJson = '[{"id": 9007199254740993}]';
  assert.throws(
    () =>
      run(convertDataTypesCommand, rawBigJson, {
        inputFormat: "json",
        schema: "id:number",
        onError: "strict",
      }),
    /precision/i,
  );
});

test("convertDataTypes: validates schema and invalid calendar dates", () => {
  assert.throws(
    () => run(convertDataTypesCommand, "[]", { schema: "" }),
    /empty/i,
  );
  assert.throws(
    () => run(convertDataTypesCommand, "[]", { schema: "x:bigint" }),
    /unsupported/i,
  );
  assert.throws(
    () =>
      run(convertDataTypesCommand, '[{"d":"2025-02-30"}]', {
        inputFormat: "json",
        schema: "d:date",
        onError: "strict",
      }),
    /invalid calendar date/i,
  );
});
