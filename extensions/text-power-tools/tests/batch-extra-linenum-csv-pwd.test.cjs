const { describe, it } = require("node:test");
const assert = require("node:assert/strict");

const { runDefinition } = require("../src/lib/execute.ts");
const { DEFAULT_SETTINGS } = require("../src/lib/types.ts");
const { insertLineNumbersCommand } = require("../src/lib/registry/generate/insertLineNumbers.ts");
const { generateRandomStringCommand } = require("../src/lib/registry/generate/generateRandomString.ts");
const { csvColumnsCommand } = require("../src/lib/registry/format/csvColumns.ts");
const { PASSWORD_CHAR_GROUPS } = require("../src/lib/transforms/generate/randomString.ts");

function exec(command, { input = "", clipboard = "", params = {}, settings = DEFAULT_SETTINGS } = {}) {
  return runDefinition(command, { input, clipboard, params, settings });
}

describe("RM-LINENUM remove line numbers", () => {
  it("strips common leading line number formats while preserving CRLF and trailing newline", () => {
    const input = [
      "1. alpha",
      "01) beta",
      "[1] gamma",
      "(2) delta",
      "3: epsilon",
      "4\tzeta",
      "5 eta",
      "  12. indented",
      "10 - dashed",
      "-2 negative",
    ].join("\n");
    const expected = [
      "alpha",
      "beta",
      "gamma",
      "delta",
      "epsilon",
      "zeta",
      "eta",
      "indented",
      "dashed",
      "negative",
    ].join("\n");

    assert.equal(exec(insertLineNumbersCommand, { input, params: { style: "remove" } }).output, expected);
    assert.equal(
      exec(insertLineNumbersCommand, { input: "1. a\r\n2. b\r\n", params: { style: "remove" } }).output,
      "a\r\nb\r\n",
    );
  });

  it("handles bare prefixes and does not strip dates, times, decimals, or alphanumeric codes", () => {
    const input = ["1.", "[1]", "12:30 meeting", "3.14 pi", "2026-01-15 event", "123abc", "plain", ""].join("\n");
    const expected = ["", "", "12:30 meeting", "3.14 pi", "2026-01-15 event", "123abc", "plain", ""].join("\n");
    assert.equal(exec(insertLineNumbersCommand, { input, params: { style: "remove" } }).output, expected);
  });
});

describe("G-EXTRA-PASSWORD random password charset", () => {
  it("preserves title verbatim, labels alpha/alphanumeric/any, and guarantees all 4 classes for length >= 4", () => {
    assert.equal(generateRandomStringCommand.title, "Random String");
    const charsetParam = generateRandomStringCommand.parameters.find((p) => p.name === "charset");
    assert.ok(charsetParam.options.some((o) => o.value === "password"));
    assert.ok(charsetParam.options.some((o) => o.value === "letters" && /alpha/i.test(o.title)));
    assert.ok(charsetParam.options.some((o) => o.value === "alphanumeric" && /alphanumeric/i.test(o.title)));
    assert.ok(charsetParam.options.some((o) => o.value === "ascii" && /any/i.test(o.title)));

    const lowerSet = new Set(PASSWORD_CHAR_GROUPS.lower);
    const upperSet = new Set(PASSWORD_CHAR_GROUPS.upper);
    const digitSet = new Set(PASSWORD_CHAR_GROUPS.digits);
    const symbolSet = new Set(PASSWORD_CHAR_GROUPS.symbols);

    const passwords = exec(generateRandomStringCommand, {
      params: { charset: "password", minLength: "12", count: "20" },
    }).output.split("\n");
    assert.equal(passwords.length, 20);
    for (const pwd of passwords) {
      assert.equal(pwd.length, 12);
      const chars = Array.from(pwd);
      assert.ok(chars.some((c) => lowerSet.has(c)), `missing lower in ${pwd}`);
      assert.ok(chars.some((c) => upperSet.has(c)), `missing upper in ${pwd}`);
      assert.ok(chars.some((c) => digitSet.has(c)), `missing digit in ${pwd}`);
      assert.ok(chars.some((c) => symbolSet.has(c)), `missing symbol in ${pwd}`);
    }

    // Minimal length 4 still satisfies all 4 classes
    const minPwd = exec(generateRandomStringCommand, {
      params: { charset: "password", minLength: "4", count: "5" },
    }).output.split("\n");
    for (const pwd of minPwd) {
      assert.equal(pwd.length, 4);
      const chars = Array.from(pwd);
      assert.ok(chars.some((c) => lowerSet.has(c)));
      assert.ok(chars.some((c) => upperSet.has(c)));
      assert.ok(chars.some((c) => digitSet.has(c)));
      assert.ok(chars.some((c) => symbolSet.has(c)));
    }

    // Exclusions work and removing all digits drops that group cleanly without crashing
    const noDigits = exec(generateRandomStringCommand, {
      params: { charset: "password", minLength: "10", exclude: "0123456789", count: "5" },
    }).output.split("\n");
    for (const pwd of noDigits) {
      assert.doesNotMatch(pwd, /\d/);
    }
  });
});

describe("CSV-FILL-CUSTOM fillEmpty operation", () => {
  it("fills empty cells across all columns or selected columns without overwriting 0 or false", () => {
    const fillTextParam = csvColumnsCommand.parameters.find((p) => p.name === "fillText");
    assert.ok(fillTextParam);
    assert.equal(fillTextParam.inline, false);

    const csv = "name,score,active\nAlice,0,\n,true,false\nBob,,true";

    assert.equal(
      exec(csvColumnsCommand, {
        input: csv,
        params: { operation: "fillEmpty", columns: "", fillText: "N/A" },
      }).output,
      "name,score,active\nAlice,0,N/A\nN/A,true,false\nBob,N/A,true",
    );

    // Selected column only
    assert.equal(
      exec(csvColumnsCommand, {
        input: csv,
        params: { operation: "fillEmpty", columns: "score", fillText: "0" },
      }).output,
      "name,score,active\nAlice,0,\n,true,false\nBob,0,true",
    );

    // Properly quotes fillText containing comma
    assert.equal(
      exec(csvColumnsCommand, {
        input: "a,b\n1,\n",
        params: { operation: "fillEmpty", columns: "b", fillText: "unknown, pending" },
      }).output,
      'a,b\n1,"unknown, pending"',
    );
  });
});
