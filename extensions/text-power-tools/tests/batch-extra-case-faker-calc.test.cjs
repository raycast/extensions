const { describe, it } = require("node:test");
const assert = require("node:assert/strict");

const { runDefinition } = require("../src/lib/execute.ts");
const { DEFAULT_SETTINGS } = require("../src/lib/types.ts");
const { changeCaseCommand } = require("../src/lib/registry/case/changeCase.ts");
const { generateFakeInternetCommand } = require("../src/lib/registry/generateFake/internet.ts");
const { generateFakeThingsTextCommand } = require("../src/lib/registry/generateFake/thingsText.ts");
const { convertColorCommand } = require("../src/lib/registry/convert/convertColor.ts");
const { adjustNumbersCommand } = require("../src/lib/registry/convert/adjustNumbers.ts");
const { convertCssUnits } = require("../src/lib/transforms/convert/cssUnits.ts");
const { calculateArithmetic } = require("../src/lib/transforms/convert/arithmetic.ts");

function run(cmd, input, params = {}) {
  return runDefinition(cmd, { input, clipboard: "", params, settings: DEFAULT_SETTINGS });
}

function isValidIsbn13(raw) {
  const digits = raw.replace(/\D/g, "");
  if (digits.length !== 13) return false;
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    sum += Number(digits[i]) * (i % 2 === 0 ? 1 : 3);
  }
  const check = (10 - (sum % 10)) % 10;
  return check === Number(digits[12]);
}

function isValidLuhn(digits) {
  if (!/^\d{15}$/.test(digits)) return false;
  let sum = 0;
  for (let i = 0; i < 15; i++) {
    let d = Number(digits[digits.length - 1 - i]);
    if (i % 2 === 1) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return sum % 10 === 0;
}

describe("CASE-KEBAB-UPPER: changeCase kebabUpperCase", () => {
  it("converts text to KEBAB-UPPER-CASE", () => {
    assert.equal(run(changeCaseCommand, "hello world", { caseType: "kebabUpperCase" }).output, "HELLO-WORLD");
    assert.equal(run(changeCaseCommand, "fooBarBaz", { caseType: "kebabUpperCase" }).output, "FOO-BAR-BAZ");
    assert.equal(run(changeCaseCommand, "api_client v2", { caseType: "kebabUpperCase" }).output, "API-CLIENT-V2");
  });
});

describe("G-EXTRA: generateFakeInternet & generateFakeThingsText", () => {
  it("generates valid macAddress, mimeType, fileExtension, and semver", () => {
    const macs = run(generateFakeInternetCommand, "", { field: "macAddress", count: "5" }).output.split("\n");
    assert.equal(macs.length, 5);
    for (const m of macs) {
      assert.match(m, /^(?:[0-9a-f]{2}:){5}[0-9a-f]{2}$/i);
    }

    const mimes = run(generateFakeInternetCommand, "", { field: "mimeType", count: "5" }).output.split("\n");
    assert.equal(mimes.length, 5);
    for (const m of mimes) {
      assert.match(m, /^[^/\s]+\/[^/\s]+$/);
    }

    const exts = run(generateFakeInternetCommand, "", { field: "fileExtension", count: "5" }).output.split("\n");
    assert.equal(exts.length, 5);
    for (const e of exts) {
      assert.ok(e.trim().length > 0 && !e.includes(" "));
    }

    const semvers = run(generateFakeInternetCommand, "", { field: "semver", count: "5" }).output.split("\n");
    assert.equal(semvers.length, 5);
    for (const s of semvers) {
      assert.match(s, /^\d+\.\d+\.\d+$/);
    }
  });

  it("generates valid colorCmyk, isbn (ISBN-13 check digit), imei (15-digit Luhn), and company", () => {
    const cmyks = run(generateFakeThingsTextCommand, "", { field: "colorCmyk", count: "5" }).output.split("\n");
    assert.equal(cmyks.length, 5);
    for (const c of cmyks) {
      assert.match(c, /^cmyk\(\d+(?:\.\d+)?%,\s*\d+(?:\.\d+)?%,\s*\d+(?:\.\d+)?%,\s*\d+(?:\.\d+)?%\)$/);
    }

    const isbns = run(generateFakeThingsTextCommand, "", { field: "isbn", count: "5" }).output.split("\n");
    assert.equal(isbns.length, 5);
    for (const i of isbns) {
      assert.ok(isValidIsbn13(i), `invalid ISBN-13: ${i}`);
    }

    const imeis = run(generateFakeThingsTextCommand, "", { field: "imei", count: "5" }).output.split("\n");
    assert.equal(imeis.length, 5);
    for (const im of imeis) {
      assert.ok(isValidLuhn(im), `invalid IMEI: ${im}`);
    }

    const companies = run(generateFakeThingsTextCommand, "", { field: "company", count: "5" }).output.split("\n");
    assert.equal(companies.length, 5);
    for (const co of companies) {
      assert.ok(co.trim().length > 0);
    }
  });
});

describe("CSS-UNITS: convertCssUnits & convertColor cssUnits mode", () => {
  it("marks new parameters inline: false with default 16", () => {
    for (const [name, def] of [
      ["cssTargetUnit", "rem"],
      ["rootFontSize", "16"],
      ["parentFontSize", "16"],
    ]) {
      const p = convertColorCommand.parameters.find((x) => x.name === name);
      assert.equal(p.inline, false);
      assert.equal(p.defaultValue, def);
    }
    assert.ok(convertColorCommand.keywords.includes("rem"));
  });

  it("converts between px, rem, em, and pt using configurable root/parent font sizes", () => {
    assert.equal(convertCssUnits("16px", "rem").output, "1rem");
    assert.equal(convertCssUnits("2rem", "px", { rootFontSize: 10 }).output, "20px");
    assert.equal(convertCssUnits("1.5em", "px", { parentFontSize: 20 }).output, "30px");
    assert.equal(convertCssUnits("12pt", "px").output, "16px");
    assert.equal(convertCssUnits("16px", "pt").output, "12pt");

    const css = "padding: 16px 24px; font-size: 1.5rem;";
    assert.equal(
      run(convertColorCommand, css, {
        target: "cssUnits",
        cssTargetUnit: "rem",
        rootFontSize: "16",
      }).output,
      "padding: 1rem 1.5rem; font-size: 1.5rem;",
    );
    assert.throws(() => convertCssUnits("16px", "rem", { rootFontSize: 0 }), /positive/i);
  });
});

describe("CALC-ARITH: calculateArithmetic & adjustNumbers calculate mode", () => {
  it("marks new parameters inline: false with safe defaults", () => {
    const scope = adjustNumbersCommand.parameters.find((p) => p.name === "calcScope");
    const append = adjustNumbersCommand.parameters.find((p) => p.name === "appendResult");
    assert.equal(scope.inline, false);
    assert.equal(scope.defaultValue, "whole");
    assert.equal(append.inline, false);
    assert.equal(append.defaultValue, "no");
    assert.ok(adjustNumbersCommand.keywords.includes("calculate"));
  });

  it("evaluates safe arithmetic expressions without eval", () => {
    assert.equal(calculateArithmetic("2 + 3 * 4").output, "14");
    assert.equal(calculateArithmetic("(2 + 3) * 4").output, "20");
    assert.equal(calculateArithmetic("10 % 3").output, "1");
    assert.equal(calculateArithmetic("2 ^ 3 ^ 2").output, "512"); // right-associative
    assert.equal(calculateArithmetic("2 ** 10").output, "1024");
    assert.equal(calculateArithmetic("-2 ^ 2").output, "-4");
    assert.equal(calculateArithmetic("2 ^ -3").output, "0.125");
    assert.equal(calculateArithmetic("0.1 + 0.2").output, "0.3");
    assert.equal(calculateArithmetic("sqrt(81) + abs(-5) + floor(2.9) + ceil(2.1) + round(2.5)").output, "22");
    assert.equal(calculateArithmetic("pow(2, 4) + min(5, 2, 9) + max(1, 7, 3)").output, "25");
    assert.equal(calculateArithmetic("round(pi * 100) / 100").output, "3.14");
    assert.equal(calculateArithmetic("round(e * 100) / 100").output, "2.72");

    assert.equal(
      run(adjustNumbersCommand, "1 + 2\r\n\r\n3 * 4\r\n", {
        base: "calculate",
        calcScope: "eachLine",
        appendResult: "yes",
      }).output,
      "1 + 2 = 3\r\n\r\n3 * 4 = 12\r\n",
    );

    assert.throws(() => calculateArithmetic("1 / 0"), /division by zero/i);
    assert.throws(() => calculateArithmetic("5 % 0"), /modulo by zero/i);
    assert.throws(() => calculateArithmetic("sqrt(-1)"), /non-negative/i);
    assert.throws(() => calculateArithmetic("process.exit(1)"), /unknown|unexpected/i);
  });
});
