const test = require("node:test");
const assert = require("node:assert/strict");

const { DEFAULT_SETTINGS } = require("../src/lib/types.ts");
const { runDefinition } = require("../src/lib/execute.ts");
const { filterPersistableParams } = require("../src/lib/stickyParams.ts");
const { jsonTransformCommand } = require("../src/lib/registry/convert/jsonTransform.ts");
const { convertNumberBaseCommand } = require("../src/lib/registry/convert/convertNumberBase.ts");
const { adjustNumbersCommand } = require("../src/lib/registry/convert/adjustNumbers.ts");
const { convertLineEndingsCommand } = require("../src/lib/registry/convert/convertLineEndings.ts");
const { convertEncodingCommand } = require("../src/lib/registry/convert/convertEncoding.ts");
const { humanizeCommand } = require("../src/lib/registry/convert/humanize.ts");
const { base64Command } = require("../src/lib/registry/encode/base64.ts");
const { urlEncodeDecodeCommand } = require("../src/lib/registry/encode/urlEncodeDecode.ts");
const { escapeQuotesCommand } = require("../src/lib/registry/encode/escapeQuotes.ts");
const { hashTextCommand } = require("../src/lib/registry/encode/hashText.ts");

function run(def, input, params = {}, settings = {}) {
  return runDefinition(def, {
    input,
    clipboard: "",
    params,
    settings: { ...DEFAULT_SETTINGS, ...settings },
  });
}

function assertParamInlineFalse(def, names) {
  for (const name of names) {
    const param = def.parameters.find((p) => p.name === name);
    assert.ok(param, `missing param "${name}" on ${def.id}`);
    assert.equal(param.inline, false, `param "${name}" on ${def.id} must have inline: false`);
  }
}

// ---------------------------------------------------------------------------
// Parameter metadata checks
// ---------------------------------------------------------------------------

test("Wave A parameters use inline: false and expectedHash uses persist: false", () => {
  assertParamInlineFalse(jsonTransformCommand, [
    "onError",
    "targetCase",
    "maxDepth",
    "emptyArrayPolicy",
    "outputFormat",
  ]);
  assertParamInlineFalse(base64Command, ["alphabet", "padding"]);
  assertParamInlineFalse(urlEncodeDecodeCommand, ["preserveEncoded"]);
  assertParamInlineFalse(escapeQuotesCommand, ["preserveExistingEscapes"]);
  assertParamInlineFalse(hashTextCommand, ["expectedHash"]);
  assertParamInlineFalse(convertNumberBaseCommand, ["minWidth"]);
  assertParamInlineFalse(adjustNumbersCommand, ["minValue", "maxValue"]);
  assertParamInlineFalse(convertEncodingCommand, ["bomMode"]);
  assertParamInlineFalse(humanizeCommand, ["fixedByteUnit"]);

  const expectedHash = hashTextCommand.parameters.find((p) => p.name === "expectedHash");
  assert.equal(expectedHash.persist, false);
  assert.deepEqual(
    filterPersistableParams(hashTextCommand, { algorithm: "sha256", expectedHash: "deadbeef" }),
    { algorithm: "sha256" },
  );
});

// ---------------------------------------------------------------------------
// A43: JSON array <-> JSONL lossless + error policy
// ---------------------------------------------------------------------------

test("A43: arrayToJsonl and jsonlToArray preserve exact numeric tokens and key order", () => {
  const arr = '[\n  {"id": 9007199254740993, "price": 3.00},\n  {"id": 10, "huge": 1e400, "z": 1, "a": 2}\n]';
  const toJsonl = run(jsonTransformCommand, arr, { mode: "arrayToJsonl" });
  assert.equal(
    toJsonl.output,
    '{"id":9007199254740993,"price":3.00}\n{"id":10,"huge":1e400,"z":1,"a":2}',
  );

  const backToArr = run(jsonTransformCommand, toJsonl.output, { mode: "jsonlToArray" });
  assert.equal(
    backToArr.output,
    '[\n  {"id":9007199254740993,"price":3.00},\n  {"id":10,"huge":1e400,"z":1,"a":2}\n]',
  );

  // Reject non-array root
  assert.throws(() => run(jsonTransformCommand, '{"a":1}', { mode: "arrayToJsonl" }), /JSON array/i);

  // Empty array
  assert.equal(run(jsonTransformCommand, "[]", { mode: "arrayToJsonl" }).output, "");

  // Invalid line handling: stop vs skip with 1-based line number
  const badJsonl = '{"a":1}\n{bad}\n{"a":3}';
  assert.throws(
    () => run(jsonTransformCommand, badJsonl, { mode: "jsonlToArray", onError: "stop" }),
    /line 2/i,
  );
  const skipped = run(jsonTransformCommand, badJsonl, { mode: "jsonlToArray", onError: "skip" });
  assert.equal(skipped.output, '[\n  {"a":1},\n  {"a":3}\n]');
  assert.match(skipped.warning, /line 2/i);
});

// ---------------------------------------------------------------------------
// B09: JSON renameKeys + maxDepth + collision detection
// ---------------------------------------------------------------------------

test("B09: renameKeys converts recursively, respects maxDepth, and detects collisions", () => {
  const input = '{"user_id":1,"nested_obj":{"first_name":"Ali","deep_val":{"inner_key":true}}}';
  const camel = run(jsonTransformCommand, input, { mode: "renameKeys", targetCase: "camelCase" });
  assert.deepEqual(JSON.parse(camel.output), {
    userId: 1,
    nestedObj: { firstName: "Ali", deepVal: { innerKey: true } },
  });

  const depth1 = run(jsonTransformCommand, input, { mode: "renameKeys", targetCase: "camelCase", maxDepth: "1" });
  assert.deepEqual(JSON.parse(depth1.output), {
    userId: 1,
    nestedObj: { first_name: "Ali", deep_val: { inner_key: true } },
  });

  const kebab = run(jsonTransformCommand, '{"userId":1,"HTTPStatus":200}', {
    mode: "renameKeys",
    targetCase: "kebab-case",
  });
  assert.deepEqual(JSON.parse(kebab.output), { "user-id": 1, "http-status": 200 });

  const pascal = run(jsonTransformCommand, '{"user_name":"Sara"}', {
    mode: "renameKeys",
    targetCase: "PascalCase",
  });
  assert.deepEqual(JSON.parse(pascal.output), { UserName: "Sara" });

  // Collision detection BEFORE overwriting
  assert.throws(
    () => run(jsonTransformCommand, '{"user_id":1,"userId":2}', { mode: "renameKeys", targetCase: "camelCase" }),
    /collision/i,
  );
  assert.throws(
    () =>
      run(jsonTransformCommand, '{"outer":{"user_id":1,"userId":2}}', {
        mode: "renameKeys",
        targetCase: "snake_case",
      }),
    /collision/i,
  );
});

// ---------------------------------------------------------------------------
// B14: JSON explodeArray + emptyArrayPolicy + outputFormat
// ---------------------------------------------------------------------------

test("B14: explodeArray expands array fields into JSON/JSONL/CSV with emptyArrayPolicy", () => {
  const input = JSON.stringify([
    { id: 1, name: "A", tags: ["x", "y"] },
    { id: 2, name: "B", tags: [] },
  ]);

  const skipJson = run(jsonTransformCommand, input, {
    mode: "explodeArray",
    path: "tags",
    emptyArrayPolicy: "skip",
    outputFormat: "json",
  });
  assert.deepEqual(JSON.parse(skipJson.output), [
    { id: 1, name: "A", tags: "x" },
    { id: 1, name: "A", tags: "y" },
  ]);

  const keepNull = run(jsonTransformCommand, input, {
    mode: "explodeArray",
    path: "tags",
    emptyArrayPolicy: "keepNull",
    outputFormat: "jsonl",
  });
  assert.equal(
    keepNull.output,
    '{"id":1,"name":"A","tags":"x"}\n{"id":1,"name":"A","tags":"y"}\n{"id":2,"name":"B","tags":null}',
  );

  const keepEmptyCsv = run(jsonTransformCommand, input, {
    mode: "explodeArray",
    path: "tags",
    emptyArrayPolicy: "keepEmpty",
    outputFormat: "csv",
  });
  assert.equal(keepEmptyCsv.output, "id,name,tags\n1,A,x\n1,A,y\n2,B,[]");

  // Nested path repeats parent & intermediate scalar fields
  const nested = JSON.stringify({ id: 9, order: { code: "ORD", items: ["p1", "p2"] } });
  const nestedRes = run(jsonTransformCommand, nested, {
    mode: "explodeArray",
    path: "order.items",
    outputFormat: "json",
  });
  assert.deepEqual(JSON.parse(nestedRes.output), [
    { id: 9, "order.code": "ORD", "order.items": "p1" },
    { id: 9, "order.code": "ORD", "order.items": "p2" },
  ]);
});

// ---------------------------------------------------------------------------
// A56: Base64 alphabet + padding
// ---------------------------------------------------------------------------

test("A56: base64 supports base64url alphabet and padding toggle", () => {
  const sample = "subjects?_d=1>>>";
  const stdPadded = run(base64Command, sample, { direction: "encode", alphabet: "standard", padding: "yes" }).output;
  assert.match(stdPadded, /[+/=]/);

  const urlNoPad = run(base64Command, sample, { direction: "encode", alphabet: "base64url", padding: "no" }).output;
  assert.ok(!urlNoPad.includes("+"));
  assert.ok(!urlNoPad.includes("/"));
  assert.ok(!urlNoPad.includes("="));
  assert.equal(urlNoPad, stdPadded.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""));

  // Round-trip decode works on unpadded base64url
  const decoded = run(base64Command, urlNoPad, { direction: "decode", alphabet: "base64url", padding: "no" }).output;
  assert.equal(decoded, sample);
});

// ---------------------------------------------------------------------------
// A57: URL encode preserveEncoded + malformed % warning/report
// ---------------------------------------------------------------------------

test("A57: URL encode preserveEncoded avoids double-encoding and reports malformed %", () => {
  const preserved = run(urlEncodeDecodeCommand, "hello world %20 %2F", {
    direction: "encode",
    mode: "url",
    preserveEncoded: "yes",
  });
  assert.equal(preserved.output, "hello%20world%20%20%20%2F");
  assert.equal(preserved.warning, undefined);

  const malformed = run(urlEncodeDecodeCommand, "ok=%20&bad=%ZZ&end=%", {
    direction: "encode",
    mode: "url",
    preserveEncoded: "yes",
  });
  assert.ok(malformed.output.includes("%20"));
  assert.ok(malformed.output.includes("%25ZZ"));
  assert.ok(malformed.output.endsWith("%25"));
  assert.match(malformed.warning, /2 malformed/i);
  assert.match(malformed.report, /%ZZ/);

  // Default preserveEncoded=no still encodes %20 -> %2520
  const normal = run(urlEncodeDecodeCommand, "%20", { direction: "encode", mode: "url" });
  assert.equal(normal.output, "%2520");
});

// ---------------------------------------------------------------------------
// A61: Escape quotes preserveExistingEscapes idempotency
// ---------------------------------------------------------------------------

test("A61: escapeQuotes with preserveExistingEscapes is idempotent for quotes and SQL", () => {
  const once = run(escapeQuotesCommand, 'say "hi" and \\"ok\\"', {
    direction: "escape",
    quoteType: "double",
    preserveExistingEscapes: "yes",
  }).output;
  const twice = run(escapeQuotesCommand, once, {
    direction: "escape",
    quoteType: "double",
    preserveExistingEscapes: "yes",
  }).output;
  assert.equal(once, 'say \\"hi\\" and \\"ok\\"');
  assert.equal(twice, once);

  const sqlOnce = run(escapeQuotesCommand, "O'Brien and O''Neil", {
    direction: "escape",
    quoteType: "sql",
    preserveExistingEscapes: "yes",
  }).output;
  const sqlTwice = run(escapeQuotesCommand, sqlOnce, {
    direction: "escape",
    quoteType: "sql",
    preserveExistingEscapes: "yes",
  }).output;
  assert.equal(sqlOnce, "O''Brien and O''Neil");
  assert.equal(sqlTwice, sqlOnce);

  // Default SQL mode remains non-idempotent as before
  const sqlDefault = run(escapeQuotesCommand, "O''Neil", {
    direction: "escape",
    quoteType: "sql",
  }).output;
  assert.equal(sqlDefault, "O''''Neil");
});

// ---------------------------------------------------------------------------
// A63: Hash Text expectedHash verification (case-insensitive trimmed, persist: false)
// ---------------------------------------------------------------------------

test("A63: hashText compares expectedHash case-insensitively without altering output", () => {
  const expected = "2CF24DBA5FB0A30E26E83B2AC5B9E29E1B161E5C1FA7425E73043362938B9824";
  const match = run(hashTextCommand, "hello", {
    algorithm: "sha256",
    mode: "whole",
    outputFormat: "hexLower",
    expectedHash: `  ${expected}  `,
  });
  assert.equal(match.output, expected.toLowerCase());
  assert.match(match.message, /MATCH/i);
  assert.match(match.report, /MATCH/i);
  assert.equal(match.warning, undefined);

  const mismatch = run(hashTextCommand, "hello", {
    algorithm: "sha256",
    mode: "whole",
    outputFormat: "hexLower",
    expectedHash: "0000",
  });
  assert.equal(mismatch.output, expected.toLowerCase());
  assert.match(mismatch.warning, /MISMATCH/i);
  assert.match(mismatch.report, /MISMATCH/i);
});

// ---------------------------------------------------------------------------
// A32: Convert Number Base minWidth
// ---------------------------------------------------------------------------

test("A32: convertNumberBase zero-pads to minWidth with sign/prefix outside and no truncation", () => {
  assert.equal(
    run(convertNumberBaseCommand, "5", { fromBase: "dec", toBase: "bin", minWidth: "8" }).output,
    "00000101",
  );
  assert.equal(
    run(convertNumberBaseCommand, "-5", { fromBase: "dec", toBase: "bin", minWidth: "8", prefix: "auto" }).output,
    "-0b00000101",
  );
  assert.equal(
    run(convertNumberBaseCommand, "255", { fromBase: "dec", toBase: "hex", minWidth: "4", prefix: "auto" }).output,
    "0x00ff",
  );
  // Wider values are never truncated
  assert.equal(
    run(convertNumberBaseCommand, "255", { fromBase: "dec", toBase: "bin", minWidth: "4" }).output,
    "11111111",
  );
  assert.throws(
    () => run(convertNumberBaseCommand, "5", { fromBase: "dec", toBase: "bin", minWidth: "-1" }),
    /non-negative/i,
  );
});

// ---------------------------------------------------------------------------
// A33: Adjust Numbers minValue / maxValue
// ---------------------------------------------------------------------------

test("A33: adjustNumbers modifies only numbers inside [minValue, maxValue]", () => {
  const res = run(adjustNumbersCommand, "1\n5\n10\n20", {
    base: "decimal",
    increment: "100",
    minValue: "5",
    maxValue: "10",
  });
  assert.equal(res.output, "1\n105\n110\n20");
  assert.match(res.message, /Adjusted 2.*skipped 2/i);

  assert.throws(
    () => run(adjustNumbersCommand, "5", { base: "decimal", increment: "1", minValue: "10", maxValue: "2" }),
    /greater than/i,
  );

  // Float bounds with integers
  const floatBounds = run(adjustNumbersCommand, "1\n2\n3\n4", {
    base: "decimal",
    increment: "10",
    minValue: "1.5",
    maxValue: "3.9",
  });
  assert.equal(floatBounds.output, "1\n12\n13\n4");
});

// ---------------------------------------------------------------------------
// A39: Convert Line Endings report
// ---------------------------------------------------------------------------

test("A39: convertLineEndings populates report with LF/CRLF/CR counts and first inconsistent line", () => {
  const mixed = run(convertLineEndingsCommand, "a\nb\r\nc\rd", { target: "lf" });
  assert.equal(mixed.output, "a\nb\nc\nd");
  assert.match(mixed.report, /LF=1, CRLF=1, CR=1/);
  assert.match(mixed.report, /line 2.*CRLF.*expected LF/i);

  const consistent = run(convertLineEndingsCommand, "a\r\nb\r\nc", { target: "lf" });
  assert.match(consistent.report, /LF=0, CRLF=2, CR=0/);
  assert.match(consistent.report, /Consistent line endings \(CRLF\)/i);
});

// ---------------------------------------------------------------------------
// A40: Convert Character Encoding bomMode
// ---------------------------------------------------------------------------

test("A40: convertEncoding handles BOM keep/add/strip and reports BOM presence", () => {
  const utf8Add = run(convertEncodingCommand, "Hi", { mode: "toUtf8Hex", bomMode: "add" });
  assert.equal(utf8Add.output, "ef bb bf 48 69");
  assert.match(utf8Add.report, /Input BOM: none/i);

  const utf8Strip = run(convertEncodingCommand, "\uFEFFHi", { mode: "toUtf8Hex", bomMode: "strip" });
  assert.equal(utf8Strip.output, "48 69");
  assert.match(utf8Strip.report, /Input BOM: present/i);

  const utf16LeAdd = run(convertEncodingCommand, "Hi", { mode: "toUtf16LeHex", bomMode: "add" });
  assert.equal(utf16LeAdd.output, "ff fe 48 00 69 00");

  const utf16BeAdd = run(convertEncodingCommand, "Hi", { mode: "toUtf16BeHex", bomMode: "add" });
  assert.equal(utf16BeAdd.output, "fe ff 00 48 00 69");

  const fromUtf8Strip = run(convertEncodingCommand, "ef bb bf 48 69", { mode: "fromUtf8Hex", bomMode: "strip" });
  assert.equal(fromUtf8Strip.output, "Hi");
  assert.match(fromUtf8Strip.report, /UTF-8/i);

  const fromUtf8Keep = run(convertEncodingCommand, "ef bb bf 48 69", { mode: "fromUtf8Hex", bomMode: "keep" });
  assert.equal(fromUtf8Keep.output, "\uFEFFHi");
});

// ---------------------------------------------------------------------------
// A41: Humanize fixedByteUnit
// ---------------------------------------------------------------------------

test("A41: humanize formats byte values in a single fixed unit for line-by-line comparison", () => {
  const res = run(humanizeCommand, "524288\n1048576\n2621440", {
    mode: "bytesBinary",
    decimals: "2",
    fixedByteUnit: "MiB",
  });
  assert.equal(res.output, "0.5 MiB\n1 MiB\n2.5 MiB");

  const decRes = run(humanizeCommand, "500000\n1500000", {
    mode: "bytesDecimal",
    decimals: "2",
    fixedByteUnit: "MB",
  });
  assert.equal(decRes.output, "0.5 MB\n1.5 MB");

  const autoRes = run(humanizeCommand, "2048 bytes\n1048576 bytes", {
    mode: "auto",
    decimals: "3",
    fixedByteUnit: "KiB",
  });
  assert.equal(autoRes.output, "2 KiB\n1024 KiB");
});
