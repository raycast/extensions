const test = require("node:test");
const assert = require("node:assert/strict");

const { DEFAULT_SETTINGS } = require("../src/lib/types.ts");
const { runDefinition } = require("../src/lib/execute.ts");
const {
  CONVERT_COMMANDS,
  convertNumberBaseCommand,
  adjustNumbersCommand,
  roundFloatsCommand,
  convertScientificCommand,
  convertDateTimeCommand,
  convertColorCommand,
  convertIndentationCommand,
  convertLineEndingsCommand,
  convertEncodingCommand,
} = require("../src/lib/registry/convert.ts");
const { PRETTIFY_COMMANDS, prettifyMinifyCommand } = require("../src/lib/registry/prettify.ts");

function run(def, input, params = {}, settings = {}) {
  return runDefinition(def, {
    input,
    clipboard: "",
    params,
    settings: { ...DEFAULT_SETTINGS, ...settings },
  });
}

test("registry exports: cliName and named exports match arrays", () => {
  assert.equal(CONVERT_COMMANDS.length, 14);
  assert.equal(PRETTIFY_COMMANDS.length, 1);
  for (const def of [...CONVERT_COMMANDS, ...PRETTIFY_COMMANDS]) {
    assert.ok(def.cliName && def.cliName.startsWith("cmd-"), `missing cliName on ${def.id}`);
  }
  assert.equal(convertLineEndingsCommand.lineBased, false);
  assert.equal(convertEncodingCommand.lineBased, false);
  assert.equal(prettifyMinifyCommand.lineBased, false);
  assert.deepEqual(
    CONVERT_COMMANDS.map((c) => c.id),
    [
      "textPowerTools.convertNumberBase",
      "textPowerTools.adjustNumbers",
      "textPowerTools.roundFloats",
      "textPowerTools.convertScientific",
      "textPowerTools.convertDateTime",
      "textPowerTools.convertColor",
      "textPowerTools.convertIndentation",
      "textPowerTools.convertLineEndings",
      "textPowerTools.convertEncoding",
      "textPowerTools.humanize",
      "textPowerTools.relativeTime",
      "textPowerTools.jsonTransform",
      "textPowerTools.markdownTools",
      "textPowerTools.convertDataTypes",
    ],
  );
  assert.equal(prettifyMinifyCommand.id, "textPowerTools.prettifyMinify");
});

test("convertNumberBase: arbitrary bases, auto-detect, uppercase hex", () => {
  assert.equal(run(convertNumberBaseCommand, "255\n0", { fromBase: "dec", toBase: "hex" }).output, "ff\n0");
  assert.equal(
    run(convertNumberBaseCommand, "255", { fromBase: "dec", toBase: "hex" }, { insertUppercaseHexNumbers: true })
      .output,
    "FF",
  );
  assert.equal(run(convertNumberBaseCommand, "10\n15", { fromBase: "dec", toBase: "bin" }).output, "1010\n1111");
  assert.equal(run(convertNumberBaseCommand, "64", { fromBase: "dec", toBase: "oct" }).output, "100");
  assert.equal(
    run(convertNumberBaseCommand, "0xff\n0b1010\n0o17\n42\nXLII", { fromBase: "auto", toBase: "dec" }).output,
    "255\n10\n15\n42\n42",
  );
  assert.equal(
    run(convertNumberBaseCommand, "123456789012345678901234567890", { fromBase: "dec", toBase: "hex" }).output,
    "18ee90ff6c373e0ee4e3f0ad2",
  );
  assert.equal(
    run(convertNumberBaseCommand, "18ee90ff6c373e0ee4e3f0ad2", { fromBase: "hex", toBase: "dec" }).output,
    "123456789012345678901234567890",
  );
});

test("convertNumberBase: 8/16/32/64-bit two's complement arithmetic", () => {
  assert.equal(run(convertNumberBaseCommand, "-1", { fromBase: "dec", toBase: "hex", arithmetic: "8" }).output, "ff");
  assert.equal(run(convertNumberBaseCommand, "ff", { fromBase: "hex", toBase: "dec", arithmetic: "8" }).output, "-1");
  assert.equal(
    run(convertNumberBaseCommand, "-1", { fromBase: "dec", toBase: "hex", arithmetic: "16" }).output,
    "ffff",
  );
  assert.equal(
    run(convertNumberBaseCommand, "ffff", { fromBase: "hex", toBase: "dec", arithmetic: "16" }).output,
    "-1",
  );
  assert.equal(
    run(convertNumberBaseCommand, "-1", { fromBase: "dec", toBase: "hex", arithmetic: "32" }).output,
    "ffffffff",
  );
  assert.equal(
    run(convertNumberBaseCommand, "ffffffff", { fromBase: "hex", toBase: "dec", arithmetic: "32" }).output,
    "-1",
  );
  assert.equal(
    run(convertNumberBaseCommand, "-1", { fromBase: "dec", toBase: "hex", arithmetic: "64" }).output,
    "ffffffffffffffff",
  );
  assert.equal(
    run(convertNumberBaseCommand, "ffffffffffffffff", { fromBase: "hex", toBase: "dec", arithmetic: "64" }).output,
    "-1",
  );
  assert.equal(
    run(convertNumberBaseCommand, "-128", { fromBase: "dec", toBase: "bin", arithmetic: "8" }).output,
    "10000000",
  );
  // Out of 8-bit range fails cleanly
  assert.throws(() => run(convertNumberBaseCommand, "256", { fromBase: "dec", toBase: "hex", arithmetic: "8" }));
  assert.throws(() => run(convertNumberBaseCommand, "100", { fromBase: "hex", toBase: "dec", arithmetic: "8" }));
});

test("convertNumberBase: Roman numerals validation (1..3999) and partial warning", () => {
  assert.equal(run(convertNumberBaseCommand, "1\n42\n1999\n3000\n3999", { fromBase: "dec", toBase: "roman" }).output, "I\nXLII\nMCMXCIX\nMMM\nMMMCMXCIX");
  assert.equal(run(convertNumberBaseCommand, "xlii\nMCMXCIX\nMMM\nMMMCMXCIX", { fromBase: "roman", toBase: "dec" }).output, "42\n1999\n3000\n3999");
  const all = Array.from({ length: 3999 }, (_, i) => String(i + 1)).join("\n");
  const allRoman = run(convertNumberBaseCommand, all, { fromBase: "dec", toBase: "roman" }).output;
  assert.equal(run(convertNumberBaseCommand, allRoman, { fromBase: "roman", toBase: "dec" }).output, all);
  assert.throws(() => run(convertNumberBaseCommand, "0", { fromBase: "dec", toBase: "roman" }));
  assert.throws(() => run(convertNumberBaseCommand, "4000", { fromBase: "dec", toBase: "roman" }));
  assert.throws(() => run(convertNumberBaseCommand, "IIII", { fromBase: "roman", toBase: "dec" }));
  const mixed = run(convertNumberBaseCommand, "10\nbad\n20", { fromBase: "dec", toBase: "hex" });
  assert.equal(mixed.output, "a\nbad\n14");
  assert.ok(mixed.warning);
});

test("adjustNumbers: decimal and hex with arbitrary and fixed-width arithmetic", () => {
  assert.equal(run(adjustNumbersCommand, "10\n-5", { base: "decimal", increment: "3" }).output, "13\n-2");
  assert.equal(run(adjustNumbersCommand, "a\nff", { base: "hex", increment: "1" }).output, "b\n100");
  assert.equal(
    run(adjustNumbersCommand, "ff", { base: "hex", increment: "1", arithmetic: "8" }).output,
    "0",
  );
  assert.equal(
    run(adjustNumbersCommand, "0", { base: "hex", increment: "-1", arithmetic: "8" }, { insertUppercaseHexNumbers: true })
      .output,
    "FF",
  );
  assert.equal(
    run(adjustNumbersCommand, "127", { base: "decimal", increment: "1", arithmetic: "8" }).output,
    "-128",
  );
  assert.throws(() => run(adjustNumbersCommand, "1", { base: "decimal", increment: "0" }));
});

test("roundFloats: all rounding modes in-place without mangling semver/words", () => {
  assert.equal(
    run(roundFloatsCommand, "pi=3.14159, price=$1.005, v1.2.3, foo2.345bar", { decimals: "2", mode: "round" }).output,
    "pi=3.14, price=$1.01, v1.2.3, foo2.345bar",
  );
  assert.equal(run(roundFloatsCommand, "3.149 -3.149", { decimals: "2", mode: "floor" }).output, "3.14 -3.15");
  assert.equal(run(roundFloatsCommand, "3.141 -3.141", { decimals: "2", mode: "ceil" }).output, "3.15 -3.14");
  assert.equal(run(roundFloatsCommand, "3.149 -3.149", { decimals: "2", mode: "trunc" }).output, "3.14 -3.14");
  assert.equal(run(roundFloatsCommand, "5 5.1 -0.001", { decimals: "2", mode: "fixed" }).output, "5.00 5.10 0.00");
  assert.equal(run(roundFloatsCommand, "3.6 5-1.4", { decimals: "0", mode: "round" }).output, "4 5-1");
  assert.throws(() => run(roundFloatsCommand, "1.2", { decimals: "-1", mode: "round" }));
});

test("convertScientific: exact string decimal shift and scientific conversion", () => {
  assert.equal(run(convertScientificCommand, "1e-4", { direction: "toDecimal" }).output, "0.0001");
  assert.equal(run(convertScientificCommand, "1e3", { direction: "toDecimal" }).output, "1000");
  assert.equal(
    run(convertScientificCommand, "1.5e25", { direction: "toDecimal" }).output,
    "15000000000000000000000000",
  );
  assert.equal(
    run(convertScientificCommand, "a=1e-4, b=-2.340e-2, c=0e10, d=0.0012e5", { direction: "toDecimal" }).output,
    "a=0.0001, b=-0.0234, c=0, d=120",
  );
  assert.equal(
    run(convertScientificCommand, "1.23456e3", { direction: "toDecimal", precision: "3" }).output,
    "1230",
  );
  assert.equal(
    run(convertScientificCommand, "0.0001 1000 15000000000000000000000000", { direction: "toScientific" }).output,
    "1e-4 1e+3 1.5e+25",
  );
  assert.equal(run(convertScientificCommand, "12345", { direction: "toScientific", precision: "3" }).output, "1.23e+4");
  assert.equal(run(convertScientificCommand, "9999", { direction: "toScientific", precision: "2" }).output, "1.0e+4");
});

test("convertDateTime: unix s/ms, ISO, datetime UTC, utc, and customLocale", () => {
  const tsSec = "1700000000";
  const tsMs = "1700000000123";
  assert.equal(run(convertDateTimeCommand, tsSec, { target: "iso" }).output, "2023-11-14T22:13:20.000Z");
  assert.equal(run(convertDateTimeCommand, tsMs, { target: "iso" }).output, "2023-11-14T22:13:20.123Z");
  assert.equal(run(convertDateTimeCommand, tsSec, { target: "datetime" }).output, "2023-11-14 22:13:20");
  assert.equal(
    run(convertDateTimeCommand, "2023-11-14 22:13:20", { target: "unixSeconds" }).output,
    tsSec,
  );
  assert.equal(
    run(convertDateTimeCommand, "2023-11-14T22:13:20.123Z", { target: "unixMs" }).output,
    tsMs,
  );
  assert.equal(
    run(convertDateTimeCommand, tsSec, { target: "utc" }).output,
    "Tue, 14 Nov 2023 22:13:20 GMT",
  );
  const localDe = run(convertDateTimeCommand, tsSec, { target: "local" }, { customLocale: "de-DE" }).output;
  assert.ok(localDe.length > 0);
  const localJa = run(convertDateTimeCommand, tsSec, { target: "local" }, { customLocale: "ja-JP" }).output;
  assert.ok(localJa.length > 0);
  assert.throws(() => run(convertDateTimeCommand, "not-a-date", { target: "iso" }));
});

test("convertColor: hex/rgb/hsl round-trips and CSS4 space/slash syntax", () => {
  assert.equal(run(convertColorCommand, "#f0a", { target: "hex6" }).output, "#ff00aa");
  assert.equal(
    run(convertColorCommand, "#ff00aa", { target: "hex3" }, { insertUppercaseHexNumbers: true }).output,
    "#F0A",
  );
  assert.equal(run(convertColorCommand, "#f0a8", { target: "hex8" }).output, "#ff00aa88");
  assert.equal(run(convertColorCommand, "#ff00aa88", { target: "hex4" }).output, "#f0a8");
  assert.equal(run(convertColorCommand, "#ff0000", { target: "rgb" }).output, "rgb(255, 0, 0)");
  assert.equal(run(convertColorCommand, "#ff000080", { target: "rgba" }).output, "rgba(255, 0, 0, 0.502)");
  assert.equal(run(convertColorCommand, "rgba(255, 0, 0, 0.502)", { target: "hex8" }).output, "#ff000080");
  assert.equal(run(convertColorCommand, "rgb(255 0 128 / 50%)", { target: "rgba" }).output, "rgba(255, 0, 128, 0.5)");
  assert.equal(run(convertColorCommand, "rgb(100% 0% 50%)", { target: "hex6" }).output, "#ff0080");
  assert.equal(run(convertColorCommand, "hsl(120, 100%, 50%)", { target: "hex6" }).output, "#00ff00");
  assert.equal(run(convertColorCommand, "hsl(0.5turn 100% 50% / 50%)", { target: "rgba" }).output, "rgba(0, 255, 255, 0.5)");
  assert.equal(run(convertColorCommand, "#00ff00", { target: "hsl" }).output, "hsl(120, 100%, 50%)");
  assert.equal(run(convertColorCommand, "#00ff0080", { target: "hsla" }).output, "hsla(120, 100%, 50%, 0.502)");
  assert.equal(
    run(convertColorCommand, "color: #00f; bg: #12345;", { target: "rgb" }).output,
    "color: rgb(0, 0, 255); bg: #12345;",
  );
  const noColor = run(convertColorCommand, "no colors here", { target: "hex6" });
  assert.ok(noColor.warning);
});

test("convertIndentation: leading whitespace only", () => {
  assert.equal(
    run(convertIndentationCommand, "\ta\tb\n\t\tc", { mode: "tabsToSpaces", toSize: "4" }).output,
    "    a\tb\n        c",
  );
  assert.equal(
    run(convertIndentationCommand, "    a    b\n      c", { mode: "spacesToTabs", fromSize: "4" }).output,
    "\ta    b\n\t  c",
  );
  assert.equal(
    run(convertIndentationCommand, "  a\n    b  c", { mode: "reindent", fromSize: "2", toSize: "4" }).output,
    "    a\n        b  c",
  );
  assert.equal(
    run(convertIndentationCommand, "    a\n        b", { mode: "reindent", fromSize: "4", toSize: "2" }).output,
    "  a\n    b",
  );
});

test("convertLineEndings: CRLF <-> LF <-> CR without reversion", () => {
  const toLf = run(convertLineEndingsCommand, "a\r\nb\rc\n", { target: "lf" });
  assert.equal(toLf.output, "a\nb\nc\n");
  assert.match(toLf.message, /2/);

  const toCrlf = run(convertLineEndingsCommand, "a\nb\nc", { target: "crlf" });
  assert.equal(toCrlf.output, "a\r\nb\r\nc");
  assert.match(toCrlf.message, /2/);

  const toCr = run(convertLineEndingsCommand, "a\r\nb\nc", { target: "cr" });
  assert.equal(toCr.output, "a\rb\rc");
  assert.match(toCr.message, /2/);

  const alreadyLf = run(convertLineEndingsCommand, "a\nb\n", { target: "lf" });
  assert.equal(alreadyLf.output, "a\nb\n");
  assert.match(alreadyLf.message, /No line endings/);
});

test("convertEncoding: all 14 modes incl. UTF-8, UTF-16LE/BE, binary, decimal, Latin-1, mojibake", () => {
  const sample = "Hi é";
  const utf8Hex = run(convertEncodingCommand, sample, { mode: "toUtf8Hex" }).output;
  assert.equal(utf8Hex, "48 69 20 c3 a9");
  assert.equal(run(convertEncodingCommand, utf8Hex, { mode: "fromUtf8Hex" }).output, sample);
  assert.equal(
    run(convertEncodingCommand, "Hi", { mode: "toUtf8Hex" }, { insertUppercaseHexNumbers: true }).output,
    "48 69",
  );

  const utf16LeHex = run(convertEncodingCommand, "Hi", { mode: "toUtf16LeHex" }).output;
  assert.equal(utf16LeHex, "48 00 69 00");
  assert.equal(run(convertEncodingCommand, utf16LeHex, { mode: "fromUtf16LeHex" }).output, "Hi");

  const utf16BeHex = run(convertEncodingCommand, "Hi", { mode: "toUtf16BeHex" }).output;
  assert.equal(utf16BeHex, "00 48 00 69");
  assert.equal(run(convertEncodingCommand, utf16BeHex, { mode: "fromUtf16BeHex" }).output, "Hi");

  const binBytes = run(convertEncodingCommand, "Hi", { mode: "toBinaryBytes" }).output;
  assert.equal(binBytes, "01001000 01101001");
  assert.equal(run(convertEncodingCommand, binBytes, { mode: "fromBinaryBytes" }).output, "Hi");
  assert.equal(run(convertEncodingCommand, "0100100001101001", { mode: "fromBinaryBytes" }).output, "Hi");

  const decBytes = run(convertEncodingCommand, "Hi", { mode: "toDecimalBytes" }).output;
  assert.equal(decBytes, "72 105");
  assert.equal(run(convertEncodingCommand, decBytes, { mode: "fromDecimalBytes" }).output, "Hi");

  const latin1Hex = run(convertEncodingCommand, "café", { mode: "toLatin1Hex" }).output;
  assert.equal(latin1Hex, "63 61 66 e9");
  assert.equal(run(convertEncodingCommand, latin1Hex, { mode: "fromLatin1Hex" }).output, "café");
  assert.throws(() => run(convertEncodingCommand, "🚀", { mode: "toLatin1Hex" }));

  const mojibake = run(convertEncodingCommand, "café", { mode: "fixMojibakeUtf8ToLatin1" }).output;
  assert.equal(mojibake, "cafÃ©");
  assert.equal(run(convertEncodingCommand, mojibake, { mode: "fixMojibakeLatin1ToUtf8" }).output, "café");
});

test("prettifyMinify: JSON prettify/minify + invalid JSON error", () => {
  const input = '{"a":1,"b":[2,3]}';
  assert.equal(run(prettifyMinifyCommand, input, { language: "json", mode: "prettify", indent: "2" }).output, '{\n  "a": 1,\n  "b": [\n    2,\n    3\n  ]\n}');
  assert.equal(run(prettifyMinifyCommand, input, { language: "json", mode: "prettify", indent: "tab" }).output, '{\n\t"a": 1,\n\t"b": [\n\t\t2,\n\t\t3\n\t]\n}');
  assert.equal(
    run(prettifyMinifyCommand, '{\n  "a": 1,\n  "b": [2, 3]\n}', { language: "json", mode: "minify" }).output,
    input,
  );
  assert.throws(() => run(prettifyMinifyCommand, "{bad json", { language: "json", mode: "prettify" }), /Invalid JSON/);
});

function stripJsonOutsideStringWhitespace(text) {
  let out = "";
  let inString = false;
  let escaped = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      out += ch;
      if (escaped) {
        escaped = false;
      } else if (ch === "\\") {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
      out += ch;
      continue;
    }
    if (ch === " " || ch === "\t" || ch === "\n" || ch === "\r") {
      continue;
    }
    out += ch;
  }
  return out;
}

test("prettifyMinify JSON (B43): lossless tokens, key order, escapes, arrays, all indents, minify", () => {
  const raw =
    '{\n  "2": 9007199254740993,\n  "1": 3.00,\n  "10": 1e400,\n  "negZero": -0,\n  "esc": "  a\\nb\\u0020c\\/d\\"e  ",\n  "nested": [[], [1, [2, 3]], {}]\n}';
  const expectedCompact =
    '{"2":9007199254740993,"1":3.00,"10":1e400,"negZero":-0,"esc":"  a\\nb\\u0020c\\/d\\"e  ","nested":[[],[1,[2,3]],{}]}';

  // Verify all 3 indent modes preserve exact raw tokens and key order
  for (const indent of ["2", "4", "tab"]) {
    const unit = indent === "tab" ? "\t" : " ".repeat(Number(indent));
    const pretty = run(prettifyMinifyCommand, raw, { language: "json", mode: "prettify", indent });
    assert.equal(pretty.requiresManualConfirmation, undefined);
    assert.equal(pretty.duplicateKeys, undefined);
    assert.equal(pretty.warning, undefined);
    assert.equal(stripJsonOutsideStringWhitespace(pretty.output), stripJsonOutsideStringWhitespace(raw));
    assert.ok(pretty.output.includes(`${unit}"2": 9007199254740993,`));
    assert.ok(pretty.output.includes(`${unit}"1": 3.00,`));
    assert.ok(pretty.output.includes(`${unit}"10": 1e400,`));
    assert.ok(pretty.output.includes(`${unit}"negZero": -0,`));
    assert.ok(pretty.output.includes(`${unit}"esc": "  a\\nb\\u0020c\\/d\\"e  ",`));
    assert.ok(pretty.output.indexOf('"2"') < pretty.output.indexOf('"1"'));
    assert.ok(pretty.output.indexOf('"1"') < pretty.output.indexOf('"10"'));
    assert.ok(pretty.output.includes(`${unit}${unit}[]`));
    assert.ok(pretty.output.includes(`${unit}${unit}{}`));

    const minified = run(prettifyMinifyCommand, pretty.output, { language: "json", mode: "minify", indent });
    assert.equal(minified.output, expectedCompact);
    assert.equal(stripJsonOutsideStringWhitespace(minified.output), stripJsonOutsideStringWhitespace(raw));
  }
});

test("prettifyMinify JSON (B43): strict validation rejects JSONC and malformed syntax", () => {
  const invalidInputs = [
    '// line comment\n{"a":1}',
    '{"a":1 /* block comment */}',
    '{"a":1,}',
    "[1,2,]",
    "{'a':1}",
    "{a:1}",
    '{"a":01}',
    '{"a":+1}',
    '{"a":1.}',
    '{"a":.1}',
    '{"a":NaN}',
    '{"a":Infinity}',
    '{"a":"line1\nline2"}',
    '{"a":"\\x20"}',
    '{"a":"\\u123"}',
    '{"a":1} trailing',
    '\uFEFF{"a":1}',
  ];
  for (const bad of invalidInputs) {
    assert.throws(
      () => run(prettifyMinifyCommand, bad, { language: "json", mode: "prettify", indent: "2" }),
      /Invalid JSON/,
      `expected rejection for: ${JSON.stringify(bad)}`,
    );
    assert.throws(
      () => run(prettifyMinifyCommand, bad, { language: "json", mode: "minify", indent: "2" }),
      /Invalid JSON/,
      `expected minify rejection for: ${JSON.stringify(bad)}`,
    );
  }
});

test("prettifyMinify JSON (B43): duplicate key detection per object scope with escape decoding", () => {
  const dup = '{\n  "status": "draft",\n  "st\\u0061tus": "ready",\n  "ok": 1\n}';
  const pretty = run(prettifyMinifyCommand, dup, { language: "json", mode: "prettify", indent: "2" });
  assert.equal(pretty.requiresManualConfirmation, true);
  assert.ok(pretty.confirmationReason);
  assert.ok(pretty.warning);
  assert.ok(!pretty.output.includes("Duplicate"));
  assert.equal(stripJsonOutsideStringWhitespace(pretty.output), stripJsonOutsideStringWhitespace(dup));
  assert.ok(pretty.output.includes('"status": "draft"'));
  assert.ok(pretty.output.includes('"st\\u0061tus": "ready"'));
  assert.deepEqual(pretty.duplicateKeys, [
    {
      key: "status",
      occurrences: [
        { line: 2, column: 3 },
        { line: 3, column: 3 },
      ],
    },
  ]);

  const minified = run(prettifyMinifyCommand, dup, { language: "json", mode: "minify", indent: "2" });
  assert.equal(minified.requiresManualConfirmation, true);
  assert.equal(minified.output, '{"status":"draft","st\\u0061tus":"ready","ok":1}');
  assert.deepEqual(minified.duplicateKeys, pretty.duplicateKeys);

  // __proto__ duplicate keys handled safely via Map
  const protoDup = '{"__proto__":1,"__proto__":2}';
  const protoRes = run(prettifyMinifyCommand, protoDup, { language: "json", mode: "minify", indent: "2" });
  assert.equal(protoRes.requiresManualConfirmation, true);
  assert.deepEqual(protoRes.duplicateKeys, [
    {
      key: "__proto__",
      occurrences: [
        { line: 1, column: 2 },
        { line: 1, column: 16 },
      ],
    },
  ]);

  // Same key in separate objects is allowed
  const distinct = '{"a":{"id":1},"b":{"id":2},"list":[{"id":3},{"id":4}]}';
  const distinctRes = run(prettifyMinifyCommand, distinct, { language: "json", mode: "prettify", indent: "2" });
  assert.equal(distinctRes.requiresManualConfirmation, undefined);
  assert.equal(distinctRes.duplicateKeys, undefined);
  assert.equal(distinctRes.warning, undefined);
});

test("B43 preview & pipeline propagation and halt semantics", () => {
  const { buildCommandPreview } = require("../src/lib/preview.ts");
  const { runPipeline } = require("../src/lib/pipelines.ts");

  const dupJson = '{"status":"draft","status":"ready"}';
  const preview = buildCommandPreview({
    command: prettifyMinifyCommand,
    input: dupJson,
    clipboard: "",
    inputSourceLabel: "Selection",
    savedParams: { language: "json", mode: "minify", indent: "2" },
    settings: DEFAULT_SETTINGS,
  });
  assert.equal(preview.canQuickRun, false);
  assert.equal(preview.requiresManualConfirmation, true);
  assert.ok(preview.confirmationReason);
  assert.equal(preview.duplicateKeys?.length, 1);
  assert.equal(preview.result?.requiresManualConfirmation, true);
  assert.equal(preview.result?.output, dupJson);
  assert.ok(preview.markdown.includes("Manual Confirmation Required"));

  // Cache key invalidates when input or params change
  const previewOtherParam = buildCommandPreview({
    command: prettifyMinifyCommand,
    input: dupJson,
    clipboard: "",
    inputSourceLabel: "Selection",
    savedParams: { language: "json", mode: "prettify", indent: "4" },
    settings: DEFAULT_SETTINGS,
  });
  assert.notEqual(preview.cacheKey, previewOtherParam.cacheKey);

  // Truncated preview never authorizes delivering full output
  const longDup = `{"status":"draft","status":"ready","pad":"${"x".repeat(2100)}"}`;
  const truncatedPreview = buildCommandPreview({
    command: prettifyMinifyCommand,
    input: longDup,
    clipboard: "",
    inputSourceLabel: "Selection",
    savedParams: { language: "json", mode: "minify", indent: "2" },
    settings: DEFAULT_SETTINGS,
  });
  assert.equal(truncatedPreview.result, undefined);
  assert.equal(truncatedPreview.canQuickRun, false);

  // approximateDiff propagates from execute through preview
  const approxCmd = {
    ...prettifyMinifyCommand,
    id: "test.approx",
    execute: () => ({ output: "diff", approximateDiff: true }),
  };
  const approxPreview = buildCommandPreview({
    command: approxCmd,
    input: "a\nb",
    clipboard: "",
    inputSourceLabel: "Selection",
    settings: DEFAULT_SETTINGS,
  });
  assert.equal(approxPreview.approximateDiff, true);
  assert.equal(approxPreview.result?.approximateDiff, true);

  // Pipeline halts immediately before executing step 2
  let step2Calls = 0;
  const spyStep = {
    id: "test.spy",
    title: "Spy Step",
    category: "Convert",
    kind: "transform",
    execute: (ctx) => {
      step2Calls += 1;
      return { output: `MUTATED:${ctx.input}` };
    },
  };
  const commandsById = new Map([
    [prettifyMinifyCommand.id, prettifyMinifyCommand],
    [spyStep.id, spyStep],
  ]);
  const pipeRes = runPipeline(
    [
      { commandId: prettifyMinifyCommand.id, params: { language: "json", mode: "prettify", indent: "2" } },
      { commandId: spyStep.id, params: {} },
    ],
    commandsById,
    dupJson,
    "",
    DEFAULT_SETTINGS,
  );
  assert.equal(step2Calls, 0);
  assert.equal(pipeRes.requiresManualConfirmation, true);
  assert.equal(pipeRes.haltedAtStep?.stepIndex, 0);
  assert.equal(pipeRes.haltedAtStep?.title, prettifyMinifyCommand.title);
  assert.match(pipeRes.confirmationReason, /step 1/i);
  assert.match(pipeRes.confirmationReason, /1:2/);
  assert.match(pipeRes.confirmationReason, /1:19/);
  assert.equal(pipeRes.steps.length, 1);
  assert.equal(pipeRes.steps[0].requiresManualConfirmation, true);
  assert.ok(pipeRes.output.includes('"status": "draft"'));
  assert.ok(pipeRes.output.includes('"status": "ready"'));
  assert.ok(!pipeRes.output.includes("MUTATED:"));
});

test("prettifyMinify: SQL prettify/minify preserving strings and stripping comments", () => {
  const sql = "SELECT a, b FROM users -- line comment\nWHERE name = 'O''Brien -- keep' /* block\ncomment */ AND id IN ( 1 , 2 );";
  const pretty = run(prettifyMinifyCommand, sql, { language: "sql", mode: "prettify", indent: "2" }).output;
  assert.ok(pretty.includes("\n"));
  assert.ok(pretty.includes("O''Brien -- keep"));

  const mini = run(prettifyMinifyCommand, sql, { language: "sql", mode: "minify" }).output;
  assert.equal(mini, "SELECT a,b FROM users WHERE name = 'O''Brien -- keep' AND id IN (1,2);");
  assert.ok(!mini.includes("line comment"));
  assert.ok(!mini.includes("block"));
});

test("prettifyMinify: JavaScript prettify/minify preserving strings, templates, regexes, spacing", () => {
  const js = `// header comment
function greet(name) {
  /* multi
     line */
  const re = /foo\\s+bar/gi;
  const msg = \`hello \${name + " /* not comment */"}\`;
  return re.test(msg) ? a + +b : a / b;
}`;
  const pretty = run(prettifyMinifyCommand, "function f(a){return a+1;}", {
    language: "javascript",
    mode: "prettify",
    indent: "4",
  }).output;
  assert.ok(pretty.includes("\n    return a + 1;"));

  const mini = run(prettifyMinifyCommand, js, { language: "javascript", mode: "minify" }).output;
  assert.ok(!mini.includes("header comment"));
  assert.ok(!mini.includes("multi"));
  assert.ok(mini.includes("/foo\\s+bar/gi"));
  assert.ok(mini.includes("`hello ${name + \" /* not comment */\"}`"));
  assert.ok(mini.includes("return re.test(msg)?a+ +b:a/b;"));
  assert.ok(mini.includes("const re="));
});

test("prettifyMinify: HTML prettify/minify stripping comments and preserving raw tags", () => {
  const html = `<!-- strip me -->
<div   class="a   b">
  <p>  Hello   world  </p>
  <pre>  line 1\n    line 2  </pre>
  <code>  const  x = 1;  </code>
  <script>  const s = "a  b";  </script>
  <style>  .a { color:  red; }  </style>
  <textarea>  keep\n  me  </textarea>
</div>`;
  const pretty = run(prettifyMinifyCommand, "<div><p>hi</p></div>", {
    language: "html",
    mode: "prettify",
    indent: "2",
  }).output;
  assert.ok(pretty.includes("\n  <p>hi</p>"));

  const mini = run(prettifyMinifyCommand, html, { language: "html", mode: "minify" }).output;
  assert.ok(!mini.includes("strip me"));
  assert.ok(mini.includes('<div class="a   b">'));
  assert.ok(mini.includes("<p> Hello world </p>"));
  assert.ok(mini.includes("<pre>  line 1\n    line 2  </pre>"));
  assert.ok(mini.includes("<code>  const  x = 1;  </code>"));
  assert.ok(mini.includes('<script>  const s = "a  b";  </script>'));
  assert.ok(mini.includes("<style>  .a { color:  red; }  </style>"));
  assert.ok(mini.includes("<textarea>  keep\n  me  </textarea>"));
  assert.ok(!mini.includes("</p>  <pre>"));
});

test("Phase 5: convertNumberBase prefix and groupDigits independent of bit width", () => {
  assert.equal(
    run(convertNumberBaseCommand, "10", {
      fromBase: "dec",
      toBase: "bin",
      arithmetic: "8",
      prefix: "auto",
      groupDigits: "4",
    }).output,
    "0b0000_1010",
  );
  assert.equal(
    run(convertNumberBaseCommand, "10", {
      fromBase: "dec",
      toBase: "bin",
      prefix: "auto",
      groupDigits: "4",
    }).output,
    "0b1010",
  );
  assert.equal(
    run(convertNumberBaseCommand, "65535", {
      fromBase: "dec",
      toBase: "hex",
      prefix: "auto",
      groupDigits: "4",
    }).output,
    "0xffff",
  );
  assert.equal(
    run(convertNumberBaseCommand, "305419896", {
      fromBase: "dec",
      toBase: "hex",
      prefix: "auto",
      groupDigits: "4",
    }).output,
    "0x1234_5678",
  );
  assert.equal(
    run(convertNumberBaseCommand, "255", {
      fromBase: "dec",
      toBase: "bin",
      arithmetic: "16",
      prefix: "auto",
      groupDigits: "8",
    }).output,
    "0b00000000_11111111",
  );
  assert.equal(
    run(convertNumberBaseCommand, "8", {
      fromBase: "dec",
      toBase: "oct",
      prefix: "auto",
    }).output,
    "0o10",
  );
  assert.equal(
    convertNumberBaseCommand.parameters.find((p) => p.name === "prefix").inline,
    false,
  );
  assert.equal(
    convertNumberBaseCommand.parameters.find((p) => p.name === "groupDigits").inline,
    false,
  );
});

test("prettifyMinify keeps autoDetect ephemeral across saved params and manual selection", () => {
  const autoDetect = prettifyMinifyCommand.parameters.find((p) => p.name === "autoDetect");
  assert.equal(autoDetect?.persist, false);
  const { filterPersistableParams } = require("../src/lib/stickyParams.ts");
  assert.deepEqual(
    filterPersistableParams(prettifyMinifyCommand, { language: "sql", mode: "prettify", autoDetect: "yes" }),
    { language: "sql", mode: "prettify" },
  );
});

test("Phase 5: adjustNumbers occurrence targeting", () => {
  assert.equal(
    run(adjustNumbersCommand, "v2 build 9", {
      base: "decimal",
      increment: "1",
      occurrence: "2",
    }).output,
    "v2 build 10",
  );
  assert.equal(
    run(adjustNumbersCommand, "v2 build 9", {
      base: "decimal",
      increment: "1",
      occurrence: "1",
    }).output,
    "v3 build 9",
  );
  assert.equal(
    run(adjustNumbersCommand, "v2 build 9\nv3 build 8", {
      base: "decimal",
      increment: "1",
      occurrence: "2",
    }).output,
    "v2 build 10\nv3 build 9",
  );
  assert.equal(
    run(adjustNumbersCommand, "v2 build 9\nv3 build 8", {
      base: "decimal",
      increment: "1",
      occurrence: "1",
    }).output,
    "v3 build 9\nv4 build 8",
  );
  assert.equal(
    run(adjustNumbersCommand, "a=0x0a b=0x0f\nc=0x01 d=0x0f", {
      base: "hex",
      increment: "1",
      occurrence: "2",
    }).output,
    "a=0x0a b=0x10\nc=0x01 d=0x10",
  );
  const oob = run(adjustNumbersCommand, "v2 build 9", {
    base: "decimal",
    increment: "1",
    occurrence: "5",
  });
  assert.equal(oob.output, "v2 build 9");
  assert.ok(oob.warning);
  assert.throws(() =>
    run(adjustNumbersCommand, "v2 build 9", { base: "decimal", increment: "1", occurrence: "0" }),
  );
  assert.equal(
    adjustNumbersCommand.parameters.find((p) => p.name === "occurrence").inline,
    false,
  );
});

test("Phase 5: roundFloats sigFigs mode", () => {
  assert.equal(
    run(roundFloatsCommand, "0.012345", { decimals: "3", mode: "sigFigs" }).output,
    "0.0123",
  );
  assert.equal(
    run(roundFloatsCommand, "-0.012345 1.2345 0", { decimals: "3", mode: "sigFigs" }).output,
    "-0.0123 1.23 0.00",
  );
  assert.throws(() => run(roundFloatsCommand, "1.23", { decimals: "0", mode: "sigFigs" }));
});

test("Phase 5: convertScientific toEngineering mode", () => {
  assert.equal(run(convertScientificCommand, "12345", { direction: "toEngineering" }).output, "12.345e3");
  assert.equal(run(convertScientificCommand, "1000", { direction: "toEngineering" }).output, "1e3");
  assert.equal(run(convertScientificCommand, "0.0001", { direction: "toEngineering" }).output, "100e-6");
  assert.equal(run(convertScientificCommand, "0.00123", { direction: "toEngineering" }).output, "1.23e-3");
  assert.equal(
    run(convertScientificCommand, "12345", { direction: "toEngineering", precision: "3" }).output,
    "12.3e3",
  );
  assert.equal(run(convertScientificCommand, "0", { direction: "toEngineering" }).output, "0e0");
});

test("Phase 5: convertDateTime sourceTimezone, targetTimezone, and Persian calendar", () => {
  const persian = run(convertDateTimeCommand, "2024-01-01T00:00:00Z", {
    target: "datetime",
    sourceTimezone: "UTC",
    targetTimezone: "Asia/Tehran",
    calendar: "persian",
  });
  assert.ok(persian.output.includes("1402-10-11 03:30"), `got: ${persian.output}`);
  assert.ok(persian.output.includes("۱۱ دی ۱۴۰۲"), `got: ${persian.output}`);

  const tehranToUtc = run(convertDateTimeCommand, "2024-01-01 03:30:00", {
    target: "iso",
    sourceTimezone: "Asia/Tehran",
    targetTimezone: "UTC",
    calendar: "gregorian",
  });
  assert.equal(tehranToUtc.output, "2024-01-01T00:00:00Z");

  assert.throws(() =>
    run(convertDateTimeCommand, "2024-01-01T00:00:00Z", { target: "iso", targetTimezone: "Invalid/Zone" }),
  );
  assert.equal(convertDateTimeCommand.parameters.find((p) => p.name === "sourceTimezone").inline, false);
  assert.equal(convertDateTimeCommand.parameters.find((p) => p.name === "targetTimezone").inline, false);
  assert.equal(convertDateTimeCommand.parameters.find((p) => p.name === "calendar").inline, false);
});

test("Phase 5: convertColor provides visual swatch preview markdown on light and dark backgrounds", () => {
  const { buildColorPreviewMarkdown } = require("../src/lib/transforms/convert/color.ts");
  const preview = buildColorPreviewMarkdown("rgba(59, 130, 246, 0.5)");
  assert.match(preview, /data:image\/svg\+xml;base64,/);
  assert.match(preview, /On light/i);
  assert.match(preview, /On dark/i);
  assert.match(preview, /alpha 0\.5/i);
  assert.equal(buildColorPreviewMarkdown("not a color"), "");
});

test("Phase 5: convertColor preserves alpha and reports light/dark contrast preview", () => {
  const { describeColorOnBackgrounds } = require("../src/lib/transforms/convert/color.ts");
  const hex8 = run(convertColorCommand, "rgba(59, 130, 246, 0.5)", { target: "hex8" });
  assert.equal(hex8.output, "#3b82f680");
  assert.match(hex8.message, /Alpha:\s*0\.5/i);
  assert.match(hex8.message, /Light\s*\(#ffffff\):/i);
  assert.match(hex8.message, /Dark\s*\(#000000\):/i);

  const hsla = run(convertColorCommand, "rgba(59, 130, 246, 0.5)", { target: "hsla" });
  assert.match(hsla.output, /0\.5\)$/);

  const hex6 = run(convertColorCommand, "rgba(59, 130, 246, 0.5)", { target: "hex6" });
  assert.equal(hex6.output, "#3b82f6");
  assert.ok(hex6.warning);

  const desc = describeColorOnBackgrounds("rgba(59, 130, 246, 0.5)");
  assert.ok(desc);
  assert.equal(desc.alpha, 0.5);
  assert.equal(desc.hasAlpha, true);
  assert.equal(desc.hex8, "#3b82f680");
  assert.ok(desc.onLight.contrastRatio > 1);
  assert.ok(desc.onDark.contrastRatio > 1);
});

test("Phase 5: convertIndentation dedentCommon", () => {
  assert.equal(
    run(convertIndentationCommand, "  a\n    b", { mode: "dedentCommon" }).output,
    "a\n  b",
  );
  assert.equal(
    run(convertIndentationCommand, "    a\n\n      b\n    c", { mode: "dedentCommon" }).output,
    "a\n\n  b\nc",
  );
  assert.equal(
    run(convertIndentationCommand, "\ta\n\t  b", { mode: "dedentCommon", fromSize: "4" }).output,
    "a\n  b",
  );
});

test("Phase 5: convertLineEndings trailingNewline preserve/ensure/strip", () => {
  const stripped = run(convertLineEndingsCommand, "line1\r\nline2\r\n", {
    target: "lf",
    trailingNewline: "strip",
  });
  assert.equal(stripped.output, "line1\nline2");
  assert.equal((stripped.output.match(/\n/g) ?? []).length, 1);

  const ensured = run(convertLineEndingsCommand, "line1\nline2", {
    target: "lf",
    trailingNewline: "ensure",
  });
  assert.equal(ensured.output, "line1\nline2\n");

  const ensuredCrlf = run(convertLineEndingsCommand, "line1\nline2", {
    target: "crlf",
    trailingNewline: "ensure",
  });
  assert.equal(ensuredCrlf.output, "line1\r\nline2\r\n");

  const preserved = run(convertLineEndingsCommand, "line1\nline2\n", {
    target: "lf",
    trailingNewline: "preserve",
  });
  assert.equal(preserved.output, "line1\nline2\n");
  assert.equal(convertLineEndingsCommand.parameters.find((p) => p.name === "trailingNewline").inline, false);
});

test("Phase 5: convertEncoding reports 1-based position on lossy Latin-1 character", () => {
  assert.throws(
    () => run(convertEncodingCommand, "aب", { mode: "toLatin1Hex" }),
    /position 2/,
  );
  assert.throws(
    () => run(convertEncodingCommand, "a🚀", { mode: "toLatin1Hex" }),
    /U\+1F680.*position 2/,
  );
});
