const { describe, it } = require("node:test");
const assert = require("node:assert/strict");

const { runDefinition } = require("../src/lib/execute.ts");
const { getSafeFence, normalizeLocale } = require("../src/lib/text.ts");
const { DEFAULT_SETTINGS } = require("../src/lib/types.ts");
const { jsonEscapeCommand } = require("../src/lib/registry/encode.ts");
const { formatContentAsTableCommand } = require("../src/lib/registry/format.ts");
const { spreadPasteCommand } = require("../src/lib/registry/slots.ts");
const { keepRandomLinesCommand } = require("../src/lib/registry/count.ts");
const { sortLinesAtColumnCommand } = require("../src/lib/registry/sort.ts");
const { modifyEncoding } = require("../src/lib/transforms/encode.ts");
const { countOccurrences, keepRandomLines } = require("../src/lib/transforms/count.ts");
const { extractInformation } = require("../src/lib/transforms/extract.ts");
const { formatContentAsTable, padLines } = require("../src/lib/transforms/format.ts");
const { generateRandomIps, insertFact } = require("../src/lib/transforms/generateCore.ts");
const { generateRandomRealFromRange } = require("../src/lib/transforms/generateNumbers.ts");
const { commaizeNumbers } = require("../src/lib/transforms/numbers.ts");
const { sortLines } = require("../src/lib/transforms/sort.ts");

describe("text helpers", () => {
  it("normalizeLocale normalizes valid tags and returns undefined for empty/invalid tags", () => {
    assert.equal(normalizeLocale("en_US"), "en-US");
    assert.equal(normalizeLocale("  de_DE  "), "de-DE");
    assert.equal(normalizeLocale("fa-IR"), "fa-IR");
    assert.equal(normalizeLocale(""), undefined);
    assert.equal(normalizeLocale("   "), undefined);
    assert.equal(normalizeLocale("not a locale!!!"), undefined);
  });

  it("getSafeFence handles embedded backticks and large outputs without stack overflow", () => {
    assert.equal(getSafeFence("plain text"), "```");
    assert.equal(getSafeFence("code ``` block"), "````");
    assert.equal(getSafeFence("````four````"), "`````");
    assert.equal(getSafeFence("`a".repeat(200_000)), "```");
  });
});

describe("sortLines", () => {
  it("handles invalid or POSIX locale tags across all sort methods", () => {
    assert.equal(sortLines("10\n2\n1", "decimal", "ascending", 1, "en_US"), "1\n2\n10");
    assert.equal(sortLines("10\n2\n1", "decimal", "ascending", 1, "invalid!!!locale"), "1\n2\n10");
    assert.equal(sortLines("b\na\nc", "caseSensitive", "ascending", 1, "en_US"), "a\nb\nc");
    assert.equal(sortLines("b\na\nc", "caseSensitive", "ascending", 1, "invalid!!!locale"), "a\nb\nc");
  });

  it("rejects single-line invalid semver and IP inputs", () => {
    assert.throws(() => sortLines("not-a-semver", "semver", "ascending"), /invalid semantic version/i);
    assert.throws(() => sortLines("not-an-ip", "ipAddress", "ascending"), /invalid IP/i);
    assert.equal(sortLines("1.2.3", "semver", "ascending"), "1.2.3");
    assert.equal(sortLines("192.168.1.1", "ipAddress", "ascending"), "192.168.1.1");
  });

  it("rejects non-positive column numbers", () => {
    assert.throws(() => sortLines("a\nb", "caseSensitiveAtColumn", "ascending", 0), /positive integer/i);
    assert.throws(() => sortLines("a\nb", "caseInsensitiveAtColumn", "ascending", -2), /positive integer/i);
    assert.throws(
      () =>
        runDefinition(sortLinesAtColumnCommand, {
          input: "a\nb",
          clipboard: "",
          params: { column: "0", sensitivity: "sensitive", direction: "ascending" },
          settings: DEFAULT_SETTINGS,
        }),
      /positive integer/i,
    );
  });

  it("sorts decimal and hexadecimal values numerically with invalid lines last", () => {
    assert.equal(sortLines("10\nfoo\n-2\n1.5", "decimal", "ascending"), "-2\n1.5\n10\nfoo");
    assert.equal(sortLines("0xff\nxyz\n-0x2\n0x10", "hexadecimal", "ascending"), "-0x2\n0x10\n0xff\nxyz");
  });
});

describe("extractInformation and countOccurrences", () => {
  it("extracts $& match only, named groups, numbered groups, and literal escapes", () => {
    assert.equal(
      extractInformation("Visit https://example.com today", "https?://\\S+", "$&", DEFAULT_SETTINGS).output,
      "https://example.com",
    );
    assert.equal(
      extractInformation("id=42 name=alice", "id=(?<id>\\d+) name=(?<name>\\w+)", "$<name>:$<id> ($$1)", DEFAULT_SETTINGS)
        .output,
      "alice:42 ($1)",
    );
    assert.equal(
      extractInformation("ab", "(a)(b)", "$12:$1\\n$2\\\\n", DEFAULT_SETTINGS).output,
      "a2:a\nb\\n",
    );
  });

  it("returns empty output for empty input in countOccurrences", () => {
    const res = countOccurrences("", { onlyAdjacent: false });
    assert.equal(res.output, "");
    assert.equal(res.message, "0 unique entry(ies)");
    assert.equal(countOccurrences("a\nb\na\na", { onlyAdjacent: true }).output, "1\ta\n1\tb\n2\ta");
  });
});

describe("spreadPaste and jsonEscapeCommand", () => {
  it("spreadPaste strips a single trailing newline from clipboard", () => {
    const repeatRes = runDefinition(spreadPasteCommand, {
      input: "1\n2\n3\n4\n",
      clipboard: "A\nB\n",
      params: { mode: "repeat", emptyLines: "include" },
      settings: DEFAULT_SETTINGS,
    });
    assert.equal(repeatRes.output, "A\nB\nA\nB\n");

    const onceCrlfRes = runDefinition(spreadPasteCommand, {
      input: "1\r\n2\r\n3\r\n",
      clipboard: "A\r\nB\r\n",
      params: { mode: "once", emptyLines: "include" },
      settings: DEFAULT_SETTINGS,
    });
    assert.equal(onceCrlfRes.output, "A\r\nB\r\n3\r\n");
  });

  it("jsonEscapeCommand linesToJsonStrings is line-based and preserves trailing newlines and CRLF", () => {
    assert.equal(
      runDefinition(jsonEscapeCommand, {
        input: "hello\nworld\n",
        clipboard: "",
        params: { mode: "linesToJsonStrings" },
        settings: DEFAULT_SETTINGS,
      }).output,
      '"hello"\n"world"\n',
    );
    assert.equal(
      runDefinition(jsonEscapeCommand, {
        input: "hello\r\nworld\r\n",
        clipboard: "",
        params: { mode: "linesToJsonStrings" },
        settings: DEFAULT_SETTINGS,
      }).output,
      '"hello"\r\n"world"\r\n',
    );
  });
});

describe("encoding", () => {
  it("encodes CRLF in HTML and XML without leaving raw CR bytes", () => {
    assert.equal(modifyEncoding("a\r\nb\rc", "html", "encode", false), "a&#10;b&#13;c");
    assert.equal(modifyEncoding("a\r\nb\rc", "xml", "encode", false), "a&#10;b&#13;c");
  });

  it("preserves CRLF and trailing newline in eachLine mode", () => {
    assert.equal(modifyEncoding("hi\r\nthere\r\n", "base64", "encode", true), "aGk=\r\ndGhlcmU=\r\n");
    assert.equal(modifyEncoding("a b\nc d\n", "url", "encode", true), "a%20b\nc%20d\n");
  });
});

describe("numbers and formatting", () => {
  it("commaizeNumbers remove mode strips only valid grouped numbers", () => {
    assert.equal(commaizeNumbers("1,000,000 and 2024,100 and 1,000,23", "remove", ","), "1000000 and 2024,100 and 1,000,23");
    assert.equal(commaizeNumbers("-1,234.56 total", "remove", ","), "-1234.56 total");
    assert.equal(commaizeNumbers("1_000_000 and 1_000_23", "remove", "_"), "1000000 and 1_000_23");
    assert.equal(commaizeNumbers("Port 8080 443 and 1 000 000", "remove", " "), "Port 8080 443 and 1000000");
    assert.equal(commaizeNumbers("Ports 80 443 22 and 1 000 000", "remove", " "), "Ports 80 443 22 and 1000000");
    assert.equal(commaizeNumbers("1000000", "add", ","), "1,000,000");
  });

  it("padLines rejects negative length and pads by grapheme count", () => {
    assert.throws(() => padLines("abc", "start", -1, "0"), /cannot be negative/i);
    assert.equal(padLines("😀", "start", 3, "."), "..😀");
    assert.equal(padLines("😀", "end", 3, "ab"), "😀ab");
  });

  it("formatContentAsTable avoids space padding around tab delimiter and defaults empty delimiter to pipe", () => {
    assert.equal(formatContentAsTable("a\tbb\nccc\td", "\t", true), "a  \tbb\nccc\td");
    assert.equal(
      runDefinition(formatContentAsTableCommand, {
        input: "a|bb\nccc|d",
        clipboard: "",
        params: { delimiter: "", padding: "padded" },
        settings: DEFAULT_SETTINGS,
      }).output,
      "a   | bb\nccc | d",
    );
  });
});

describe("remove and generators", () => {
  it("keepRandomLines samples 99% accurately and defaults percentage to 50%", () => {
    const input = Array.from({ length: 5000 }, (_, i) => `line-${i}`).join("\n");
    const sampled = keepRandomLines(input, 99, "percentage").split("\n");
    assert.equal(sampled.length, 4950);
    assert.equal(new Set(sampled).size, 4950);

    const pctDefault = runDefinition(keepRandomLinesCommand, {
      input: Array.from({ length: 20 }, (_, i) => `l${i}`).join("\n"),
      clipboard: "",
      params: { unit: "percentage", amount: "" },
      settings: DEFAULT_SETTINGS,
    });
    assert.equal(pctDefault.output.split("\n").length, 10);
  });

  it("generateRandomRealFromRange preserves tiny scientific notation values", () => {
    const values = generateRandomRealFromRange(1e-25, 2e-25, 5).split("\n");
    for (const v of values) {
      assert.notEqual(v, "0");
      assert.ok(Number(v) >= 1e-25 && Number(v) <= 2e-25, `unexpected value ${v}`);
    }
  });

  it("generateRandomIps generates valid IPv4 and IPv6 strings", () => {
    const ipv4 = generateRandomIps("ipv4", 5).split("\n");
    for (const ip of ipv4) {
      assert.match(ip, /^\d{1,3}(\.\d{1,3}){3}$/);
    }
    const ipv6 = generateRandomIps("ipv6", 5).split("\n");
    for (const ip of ipv6) {
      assert.ok(ip.includes(":"), `expected colon in ${ip}`);
      assert.match(ip, /^[0-9a-f:]+$/);
    }
  });

  it("insertFact handles invalid customLocale gracefully", () => {
    const out = insertFact("localDate", { ...DEFAULT_SETTINGS, customLocale: "invalid!!!locale" });
    assert.ok(out.length > 0);
  });
});
