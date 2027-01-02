const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const { runDefinition } = require("../src/lib/execute.ts");
const { DEFAULT_SETTINGS } = require("../src/lib/types.ts");
const {
  GENERATE_COMMANDS,
  generateIdsCommand,
  generateRandomFromListCommand,
  generateRandomNumberCommand,
  generateRandomStringCommand,
  insertDateTimeCommand,
  insertLineNumbersCommand,
  insertNumberSequenceCommand,
  insertSequenceCommand,
} = require("../src/lib/registry/generate.ts");
const {
  GENERATE_FAKE_COMMANDS,
  generateFakeDateTimeCommand,
  generateFakeInternetCommand,
  generateFakeLocationCommand,
  generateFakePersonCommand,
  generateFakeThingsTextCommand,
} = require("../src/lib/registry/generateFake.ts");
const {
  SLOT_COMMANDS,
  pasteTextSlotCommand,
  setTextSlotCommand,
  spreadPasteCommand,
} = require("../src/lib/registry/slots.ts");

function exec(command, { input = "", clipboard = "", params = {}, settings = DEFAULT_SETTINGS } = {}) {
  return runDefinition(command, { input, clipboard, params, settings });
}

describe("registry metadata & faker isolation", () => {
  it("exports all required commands with explicit cliName and category", () => {
    assert.equal(GENERATE_COMMANDS.length, 8);
    assert.equal(GENERATE_FAKE_COMMANDS.length, 5);
    assert.equal(SLOT_COMMANDS.length, 3);

    for (const cmd of [...GENERATE_COMMANDS, ...GENERATE_FAKE_COMMANDS]) {
      assert.equal(cmd.category, "Generate");
      assert.match(cmd.cliName, /^cmd-[a-z0-9-]+$/);
    }
    for (const cmd of SLOT_COMMANDS) {
      assert.equal(cmd.category, "TextSlots");
      assert.match(cmd.cliName, /^cmd-[a-z0-9-]+$/);
    }

    assert.equal(pasteTextSlotCommand.kind, "pasteSlot");
    assert.equal(setTextSlotCommand.kind, "setSlot");
    assert.equal(spreadPasteCommand.lineBased, true);
    assert.equal(insertLineNumbersCommand.lineBased, true);
  });

  it("keeps src/lib/registry/generate.ts and generateCore.ts free of @faker-js/faker", () => {
    const genReg = fs.readFileSync(path.join(__dirname, "../src/lib/registry/generate.ts"), "utf8");
    const genCore = fs.readFileSync(path.join(__dirname, "../src/lib/transforms/generateCore.ts"), "utf8");
    assert.doesNotMatch(genReg, /@faker-js\/faker|generateFaker/);
    assert.doesNotMatch(genCore, /@faker-js\/faker|generateFaker/);
  });

  it("uses only explicit locale subpath imports in faker modules", () => {
    const fakerDir = path.join(__dirname, "../src/lib/transforms/faker");
    const files = fs
      .readdirSync(fakerDir)
      .filter((f) => f.endsWith(".ts"))
      .sort();
    const allMatches = new Set();

    for (const file of files) {
      const src = fs.readFileSync(path.join(fakerDir, file), "utf8");
      assert.doesNotMatch(src, /allFakers/);
      assert.doesNotMatch(src, /from\s+["']@faker-js\/faker["']/);
      const matches = src.match(/@faker-js\/faker\/locale\/[a-z]+/g) || [];
      for (const m of matches) {
        allMatches.add(m);
      }
      if (file !== "person.ts") {
        assert.deepEqual(matches, ["@faker-js/faker/locale/en"], `${file} should only import English Faker locale`);
      }
    }

    assert.deepEqual([...allMatches].sort(), [
      "@faker-js/faker/locale/de",
      "@faker-js/faker/locale/en",
      "@faker-js/faker/locale/es",
      "@faker-js/faker/locale/fr",
      "@faker-js/faker/locale/it",
      "@faker-js/faker/locale/ja",
      "@faker-js/faker/locale/nl",
      "@faker-js/faker/locale/ru",
    ]);
  });
});

describe("generateIdsCommand", () => {
  it("generates valid UUID v4", () => {
    const lines = exec(generateIdsCommand, { params: { type: "uuidV4", count: "10" } }).output.split("\n");
    assert.equal(lines.length, 10);
    assert.equal(new Set(lines).size, 10);
    for (const id of lines) {
      assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    }
  });

  it("generates valid UUID v4 without dashes", () => {
    const lines = exec(generateIdsCommand, { params: { type: "uuidV4NoDash", count: "5" } }).output.split("\n");
    assert.equal(lines.length, 5);
    for (const id of lines) {
      assert.match(id, /^[0-9a-f]{12}4[0-9a-f]{3}[89ab][0-9a-f]{15}$/);
    }
  });

  it("generates valid RFC 9562 UUID v7 embedding current timestamp", () => {
    const before = Date.now();
    const lines = exec(generateIdsCommand, { params: { type: "uuidV7", count: "5" } }).output.split("\n");
    const after = Date.now();
    assert.equal(lines.length, 5);
    assert.equal(new Set(lines).size, 5);
    for (const id of lines) {
      assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
      const hex = id.replace(/-/g, "");
      const ts = Number(BigInt(`0x${hex.slice(0, 12)}`));
      assert.ok(ts >= before && ts <= after, `UUIDv7 timestamp ${ts} outside [${before}, ${after}]`);
    }
  });

  it("generates valid Crockford Base32 ULID embedding current timestamp", () => {
    const CROCKFORD = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
    const before = Date.now();
    const lines = exec(generateIdsCommand, { params: { type: "ulid", count: "5" } }).output.split("\n");
    const after = Date.now();
    assert.equal(lines.length, 5);
    assert.equal(new Set(lines).size, 5);
    for (const id of lines) {
      assert.match(id, /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/);
      let ts = 0n;
      for (const ch of id.slice(0, 10)) {
        ts = ts * 32n + BigInt(CROCKFORD.indexOf(ch));
      }
      assert.ok(Number(ts) >= before && Number(ts) <= after);
    }
  });

  it("generates valid 24-char lowercase CUID2 starting with a letter", () => {
    const lines = exec(generateIdsCommand, { params: { type: "cuid2", count: "10" } }).output.split("\n");
    assert.equal(lines.length, 10);
    assert.equal(new Set(lines).size, 10);
    for (const id of lines) {
      assert.match(id, /^[a-z][a-z0-9]{23}$/);
    }
  });

  it("generates valid 21-char URL-safe NanoID", () => {
    const lines = exec(generateIdsCommand, { params: { type: "nanoid", count: "10" } }).output.split("\n");
    assert.equal(lines.length, 10);
    assert.equal(new Set(lines).size, 10);
    for (const id of lines) {
      assert.match(id, /^[A-Za-z0-9_-]{21}$/);
    }
  });
});

describe("insertLineNumbersCommand", () => {
  it("supports plain and zero-padded styles with custom start and step", () => {
    assert.equal(
      exec(insertLineNumbersCommand, { input: "a\nb\nc", params: { style: "plain", start: "1", step: "1" } }).output,
      "1 a\n2 b\n3 c",
    );
    assert.equal(
      exec(insertLineNumbersCommand, { input: "a\nb\nc\n", params: { style: "padded", start: "5", step: "5" } }).output,
      "05 a\n10 b\n15 c\n",
    );
    assert.equal(
      exec(insertLineNumbersCommand, { input: "a\r\nb\r\n", params: { style: "plain", start: "10", step: "-2" } })
        .output,
      "10 a\r\n8 b\r\n",
    );
  });
});

describe("insertNumberSequenceCommand", () => {
  it("generates decimal, hex, and roman sequences with start, count, and step", () => {
    assert.equal(
      exec(insertNumberSequenceCommand, { params: { base: "decimal", start: "10", count: "4", step: "5" } }).output,
      "10\n15\n20\n25",
    );
    assert.equal(
      exec(insertNumberSequenceCommand, {
        params: { base: "hex", start: "a", count: "4", step: "2" },
        settings: { ...DEFAULT_SETTINGS, insertUppercaseHexNumbers: false },
      }).output,
      "a\nc\ne\n10",
    );
    assert.equal(
      exec(insertNumberSequenceCommand, {
        params: { base: "hex", start: "a", count: "4", step: "2" },
        settings: { ...DEFAULT_SETTINGS, insertUppercaseHexNumbers: true },
      }).output,
      "A\nC\nE\n10",
    );
    assert.equal(
      exec(insertNumberSequenceCommand, { params: { base: "roman", start: "1", count: "5", step: "1" } }).output,
      "I\nII\nIII\nIV\nV",
    );
    assert.throws(
      () => exec(insertNumberSequenceCommand, { params: { base: "decimal", start: "1", count: "5", step: "0" } }),
      /non-zero/i,
    );
  });
});

describe("insertSequenceCommand and insertDateTimeCommand", () => {
  it("generates predefined sequences", () => {
    assert.equal(
      exec(insertSequenceCommand, { params: { sequence: "lowercaseLetters", count: "3" } }).output,
      "a\nb\nc",
    );
    assert.equal(
      exec(insertSequenceCommand, { params: { sequence: "natoPhonetic", count: "2" } }).output,
      "Alfa\nBravo",
    );
    assert.equal(exec(insertSequenceCommand, { params: { sequence: "lowercaseGreek", count: "3" } }).output, "α\nβ\nγ");
    assert.equal(
      exec(insertSequenceCommand, { params: { sequence: "monthsShortEn", count: "3" } }).output,
      "Jan\nFeb\nMar",
    );
    assert.equal(
      exec(insertSequenceCommand, { params: { sequence: "daysLongEn", count: "2" } }).output,
      "Monday\nTuesday",
    );
  });

  it("generates date/time formats", () => {
    assert.match(
      exec(insertDateTimeCommand, { params: { kind: "utcTimestamp" } }).output,
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/,
    );
    assert.match(exec(insertDateTimeCommand, { params: { kind: "unixTimestamp" } }).output, /^\d+$/);
    assert.ok(exec(insertDateTimeCommand, { params: { kind: "date" } }).output.length > 0);
  });
});

describe("generateRandomNumberCommand", () => {
  it("generates int, float, and hex within bounds respecting uppercase hex setting", () => {
    const ints = exec(generateRandomNumberCommand, {
      params: { type: "int", min: "10", max: "20", count: "15" },
    }).output.split("\n");
    assert.equal(ints.length, 15);
    for (const s of ints) {
      assert.match(s, /^\d+$/);
      const v = Number(s);
      assert.ok(v >= 10 && v <= 20);
    }

    const floats = exec(generateRandomNumberCommand, {
      params: { type: "float", min: "1.5", max: "2.5", count: "10" },
    }).output.split("\n");
    assert.equal(floats.length, 10);
    for (const s of floats) {
      const v = Number(s);
      assert.ok(Number.isFinite(v) && v >= 1.5 && v <= 2.5);
    }

    const hexUpper = exec(generateRandomNumberCommand, {
      params: { type: "hex", min: "a", max: "ff", count: "10" },
      settings: { ...DEFAULT_SETTINGS, insertUppercaseHexNumbers: true },
    }).output.split("\n");
    assert.equal(hexUpper.length, 10);
    for (const s of hexUpper) {
      assert.match(s, /^[0-9A-F]+$/);
      const v = parseInt(s, 16);
      assert.ok(v >= 0xa && v <= 0xff);
    }

    const hexLower = exec(generateRandomNumberCommand, {
      params: { type: "hex", min: "10", max: "1f", count: "5" },
      settings: { ...DEFAULT_SETTINGS, insertUppercaseHexNumbers: false },
    }).output.split("\n");
    for (const s of hexLower) {
      assert.match(s, /^[0-9a-f]+$/);
    }
  });
});

describe("generateRandomStringCommand and generateRandomFromListCommand", () => {
  it("generates fixed-length strings when maxLength is blank", () => {
    const lines = exec(generateRandomStringCommand, {
      params: { charset: "alphanumeric", minLength: "16", maxLength: "", count: "5" },
    }).output.split("\n");
    assert.equal(lines.length, 5);
    for (const s of lines) {
      assert.match(s, /^[A-Za-z0-9]{16}$/);
    }
  });

  it("generates variable-length strings in [minLength, maxLength] and respects uppercase hex", () => {
    const lines = exec(generateRandomStringCommand, {
      params: { charset: "hex", minLength: "8", maxLength: "12", count: "20" },
      settings: { ...DEFAULT_SETTINGS, insertUppercaseHexNumbers: true },
    }).output.split("\n");
    assert.equal(lines.length, 20);
    for (const s of lines) {
      assert.match(s, /^[0-9A-F]{8,12}$/);
    }
    assert.throws(
      () => exec(generateRandomStringCommand, { params: { charset: "letters", minLength: "10", maxLength: "5" } }),
      /cannot be lower/i,
    );
  });

  it("picks random items from a comma-separated list", () => {
    const allowed = new Set(["alpha", "beta", "gamma"]);
    const lines = exec(generateRandomFromListCommand, {
      params: { items: "alpha, beta, gamma", count: "10" },
    }).output.split("\n");
    assert.equal(lines.length, 10);
    for (const item of lines) {
      assert.ok(allowed.has(item));
    }
  });
});

describe("Faker commands", () => {
  it("generateFakePersonCommand works across all fields, genders, and 8 locales", () => {
    const fields = ["fullName", "firstName", "middleName", "lastName", "title"];
    const genders = ["any", "male", "female"];
    const locales = ["en", "de", "fr", "es", "it", "nl", "ru", "ja"];

    for (const locale of locales) {
      for (const field of fields) {
        const out = exec(generateFakePersonCommand, {
          params: { field, gender: "any", count: "2", locale },
        }).output.split("\n");
        assert.equal(out.length, 2, `${locale}/${field} count`);
        assert.ok(
          out.every((line) => line.trim().length > 0),
          `${locale}/${field} non-empty`,
        );
      }
    }
    for (const gender of genders) {
      const out = exec(generateFakePersonCommand, {
        params: { field: "firstName", gender, count: "3", locale: "en" },
      }).output.split("\n");
      assert.equal(out.length, 3);
      assert.ok(out.every((line) => line.trim().length > 0));
    }
  });

  it("generateFakeLocationCommand works across all fields including polygon coordinates", () => {
    const fields = [
      "continent",
      "country",
      "countryCode",
      "state",
      "city",
      "district",
      "address",
      "zipCode",
      "phoneNumber",
    ];
    for (const field of fields) {
      const lines = exec(generateFakeLocationCommand, { params: { field, count: "3" } }).output.split("\n");
      assert.equal(lines.length, 3, field);
      assert.ok(
        lines.every((l) => l.trim().length > 0),
        field,
      );
    }

    const coordFields = [
      "coordinatesGlobal",
      "coordinatesAfrica",
      "coordinatesAsia",
      "coordinatesEurope",
      "coordinatesNorthAmerica",
      "coordinatesSouthAmerica",
    ];
    for (const field of coordFields) {
      const lines = exec(generateFakeLocationCommand, { params: { field, count: "3" } }).output.split("\n");
      assert.equal(lines.length, 3, field);
      for (const line of lines) {
        assert.match(line, /^-?\d+\.\d{6}, -?\d+\.\d{6}$/, `${field}: ${line}`);
        const [lat, lon] = line.split(", ").map(Number);
        assert.ok(lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180);
      }
    }
  });

  it("generateFakeInternetCommand works across all fields with valid formats", () => {
    for (const field of ["ipv4", "ipv6", "domain", "email", "username", "filepath", "url"]) {
      const lines = exec(generateFakeInternetCommand, { params: { field, count: "3" } }).output.split("\n");
      assert.equal(lines.length, 3, field);
      assert.ok(
        lines.every((l) => l.trim().length > 0),
        field,
      );
    }
    assert.match(
      exec(generateFakeInternetCommand, { params: { field: "ipv4", count: "1" } }).output,
      /^(?:\d{1,3}\.){3}\d{1,3}$/,
    );
    assert.match(
      exec(generateFakeInternetCommand, { params: { field: "email", count: "1" } }).output,
      /^[^@\s]+@[^@\s]+\.[^@\s]+$/,
    );
    assert.match(exec(generateFakeInternetCommand, { params: { field: "url", count: "1" } }).output, /^https?:\/\//);
  });

  it("generateFakeDateTimeCommand works across all fields including ASCII calendar", () => {
    assert.match(
      exec(generateFakeDateTimeCommand, { params: { field: "date", count: "1" } }).output,
      /^\d{4}-\d{2}-\d{2}$/,
    );
    assert.match(
      exec(generateFakeDateTimeCommand, { params: { field: "time12", count: "1" } }).output,
      /^\d{1,2}:\d{2}:\d{2}\s[AP]M$/,
    );
    assert.match(
      exec(generateFakeDateTimeCommand, { params: { field: "time24", count: "1" } }).output,
      /^\d{2}:\d{2}:\d{2}$/,
    );
    for (const field of ["timezone", "weekdayShort", "weekdayLong", "monthShort", "monthLong"]) {
      const lines = exec(generateFakeDateTimeCommand, { params: { field, count: "3" } }).output.split("\n");
      assert.equal(lines.length, 3, field);
      assert.ok(
        lines.every((l) => l.trim().length > 0),
        field,
      );
    }
    const calendars = exec(generateFakeDateTimeCommand, { params: { field: "calendar", count: "2" } }).output.split(
      "\n\n",
    );
    assert.equal(calendars.length, 2);
    for (const cal of calendars) {
      assert.match(cal, /Su Mo Tu We Th Fr Sa/);
      assert.match(cal, /\b1\b/);
      assert.match(cal, /\b28\b/);
    }
  });

  it("generateFakeThingsTextCommand works across all fields and respects lorem settings", () => {
    for (const field of ["color", "food", "animal", "word", "sentence"]) {
      const lines = exec(generateFakeThingsTextCommand, { params: { field, count: "3" } }).output.split("\n");
      assert.equal(lines.length, 3, field);
      assert.ok(
        lines.every((l) => l.trim().length > 0),
        field,
      );
    }
    const paragraphs = exec(generateFakeThingsTextCommand, { params: { field: "paragraph", count: "2" } }).output.split(
      "\n\n",
    );
    assert.equal(paragraphs.length, 2);

    const customSettings = {
      ...DEFAULT_SETTINGS,
      loremIpsumMinWordsPerSentence: 5,
      loremIpsumMaxWordsPerSentence: 5,
      loremIpsumMinSentencesPerParagraph: 2,
      loremIpsumMaxSentencesPerParagraph: 2,
    };
    const loremSentences = exec(generateFakeThingsTextCommand, {
      params: { field: "loremSentence", count: "3" },
      settings: customSettings,
    }).output.split("\n");
    assert.equal(loremSentences.length, 3);
    for (const s of loremSentences) {
      assert.equal(s.trim().split(/\s+/).length, 5);
    }

    const loremParagraphs = exec(generateFakeThingsTextCommand, {
      params: { field: "loremParagraph", count: "2" },
      settings: customSettings,
    }).output.split("\n\n");
    assert.equal(loremParagraphs.length, 2);
    for (const p of loremParagraphs) {
      const sentenceCount = p.split(".").filter((x) => x.trim().length > 0).length;
      assert.equal(sentenceCount, 2);
    }
  });
});

describe("spreadPasteCommand (slots.ts)", () => {
  it("strips single trailing newline from clipboard and preserves target trailing newline and CRLF", () => {
    assert.equal(
      exec(spreadPasteCommand, {
        input: "1\n2\n3\n4\n",
        clipboard: "A\nB\n",
        params: { mode: "repeat", emptyLines: "include" },
      }).output,
      "A\nB\nA\nB\n",
    );
    assert.equal(
      exec(spreadPasteCommand, {
        input: "1\r\n2\r\n3\r\n",
        clipboard: "A\r\nB\r\n",
        params: { mode: "once", emptyLines: "include" },
      }).output,
      "A\r\nB\r\n3\r\n",
    );
    assert.equal(
      exec(spreadPasteCommand, {
        input: "1\n2\n3\n",
        clipboard: "A\n\nB\n\n",
        params: { mode: "once", emptyLines: "skip" },
      }).output,
      "A\nB\n3\n",
    );
    assert.equal(
      exec(spreadPasteCommand, {
        input: "keep\nme\n",
        clipboard: "\n\n",
        params: { mode: "repeat", emptyLines: "skip" },
      }).output,
      "keep\nme\n",
    );
  });
});

describe("Phase 5 upgrades", () => {
  const { insertFact } = require("../src/lib/transforms/generate/dateTime.ts");
  const { COHERENT_CITIES } = require("../src/lib/transforms/faker/location.ts");

  it("marks all newly added parameters as inline: false and preserves setTextSlot.content persist: false", () => {
    const expectedInlineFalse = [
      [insertLineNumbersCommand, ["scope", "skipEmpty"]],
      [insertNumberSequenceCommand, ["padWidth"]],
      [insertSequenceCommand, ["startAt", "overflow"]],
      [insertDateTimeCommand, ["customFormat", "timezone"]],
      [generateRandomNumberCommand, ["unique"]],
      [generateRandomFromListCommand, ["delimiter"]],
      [generateFakeInternetCommand, ["emailDomain"]],
      [generateFakeDateTimeCommand, ["startDate", "endDate", "excludeWeekdays"]],
      [generateFakeThingsTextCommand, ["maxChars"]],
      [setTextSlotCommand, ["mode", "separator"]],
      [spreadPasteCommand, ["placement", "placementSeparator"]],
    ];

    for (const [cmd, names] of expectedInlineFalse) {
      for (const name of names) {
        const param = cmd.parameters.find((p) => p.name === name);
        assert.ok(param, `${cmd.id} missing parameter ${name}`);
        assert.equal(param.inline, false, `${cmd.id}.${name} must have inline: false`);
      }
    }

    const contentParam = setTextSlotCommand.parameters.find((p) => p.name === "content");
    assert.equal(contentParam.persist, false);
    const modeParam = setTextSlotCommand.parameters.find((p) => p.name === "mode");
    assert.equal(modeParam.defaultValue, "replace");
    assert.deepEqual(
      modeParam.options.map((o) => o.value),
      ["replace", "append"],
    );
    const sepParam = setTextSlotCommand.parameters.find((p) => p.name === "separator");
    assert.equal(sepParam.defaultValue, "\n");
  });

  it("insertLineNumbers supports scope and skipEmpty", () => {
    assert.equal(
      exec(insertLineNumbersCommand, {
        input: "a\nb\n\nc\nd\ne",
        params: { style: "plain", start: "1", step: "1", scope: "perParagraph", skipEmpty: "yes" },
      }).output,
      "1 a\n2 b\n\n1 c\n2 d\n3 e",
    );
    assert.equal(
      exec(insertLineNumbersCommand, {
        input: "a\n\nb\n\nc",
        params: { style: "padded", start: "10", step: "5", scope: "perParagraph", skipEmpty: "yes" },
      }).output,
      "10 a\n\n10 b\n\n10 c",
    );
    assert.equal(
      exec(insertLineNumbersCommand, {
        input: "a\n\nb",
        params: { style: "plain", start: "1", step: "1", scope: "all", skipEmpty: "yes" },
      }).output,
      "1 a\n\n2 b",
    );
    assert.equal(
      exec(insertLineNumbersCommand, {
        input: "a\nb\n\nc",
        params: { style: "plain", start: "1", step: "1", scope: "perParagraph", skipEmpty: "no" },
      }).output,
      "1 a\n2 b\n3 \n1 c",
    );
  });

  it("insertNumberSequence supports padWidth", () => {
    assert.equal(
      exec(insertNumberSequenceCommand, {
        params: { base: "decimal", start: "9", count: "2", step: "1", padWidth: "3" },
      }).output,
      "009\n010",
    );
    assert.equal(
      exec(insertNumberSequenceCommand, {
        params: { base: "decimal", start: "-9", count: "2", step: "-1", padWidth: "3" },
      }).output,
      "-009\n-010",
    );
    assert.equal(
      exec(insertNumberSequenceCommand, {
        params: { base: "hex", start: "9", count: "2", step: "1", padWidth: "4" },
        settings: { ...DEFAULT_SETTINGS, insertUppercaseHexNumbers: true },
      }).output,
      "0009\n000A",
    );
    assert.throws(
      () =>
        exec(insertNumberSequenceCommand, {
          params: { base: "decimal", start: "1", count: "2", padWidth: "-1" },
        }),
      /non-negative/i,
    );
  });

  it("insertSequence supports startAt (value or 1-based index) and overflow modes", () => {
    assert.equal(
      exec(insertSequenceCommand, {
        params: { sequence: "lowercaseLetters", startAt: "z", overflow: "wrap", count: "2" },
      }).output,
      "z\na",
    );
    assert.equal(
      exec(insertSequenceCommand, {
        params: { sequence: "lowercaseLetters", startAt: "26", overflow: "wrap", count: "2" },
      }).output,
      "z\na",
    );
    assert.equal(
      exec(insertSequenceCommand, {
        params: { sequence: "lowercaseLetters", startAt: "y", overflow: "stop", count: "5" },
      }).output,
      "y\nz",
    );
    assert.equal(
      exec(insertSequenceCommand, {
        params: { sequence: "lowercaseLetters", startAt: "y", overflow: "clamp", count: "4" },
      }).output,
      "y\nz\nz\nz",
    );
    assert.equal(
      exec(insertSequenceCommand, {
        params: { sequence: "natoPhonetic", startAt: "zulu", overflow: "wrap", count: "2" },
      }).output,
      "Zulu\nAlfa",
    );
    assert.throws(
      () =>
        exec(insertSequenceCommand, {
          params: { sequence: "lowercaseLetters", startAt: "27", count: "2" },
        }),
      /out of range/i,
    );
    assert.throws(
      () =>
        exec(insertSequenceCommand, {
          params: { sequence: "lowercaseLetters", startAt: "doesNotExist", count: "2" },
        }),
      /not found/i,
    );
  });

  it("insertDateTime supports customFormat, timezone, and deterministic now injection", () => {
    const fixedNow = new Date("2026-01-15T12:34:56.789Z");
    assert.equal(
      insertFact("utcTimestamp", DEFAULT_SETTINGS, {
        now: fixedNow,
        customFormat: "YYYY-MM-DD HH:mm:ss",
        timezone: "UTC",
      }),
      "2026-01-15 12:34:56",
    );
    // Asia/Tehran is UTC+03:30 year-round (no DST since 2022)
    assert.equal(
      insertFact("utcTimestamp", DEFAULT_SETTINGS, {
        now: fixedNow,
        customFormat: "YYYY-MM-DD HH:mm:ss.SSS Z [at] hh:mm A",
        timezone: "Asia/Tehran",
      }),
      "2026-01-15 16:04:56.789 +03:30 at 04:04 PM",
    );
    assert.equal(
      insertFact("unixTimestamp", DEFAULT_SETTINGS, { now: fixedNow }),
      String(Math.floor(fixedNow.getTime() / 1000)),
    );
    assert.equal(insertFact("utcTimestamp", DEFAULT_SETTINGS, { now: fixedNow }), "2026-01-15T12:34:56.789Z");
    assert.throws(
      () => exec(insertDateTimeCommand, { params: { kind: "utcTimestamp", timezone: "Mars/Olympus" } }),
      /invalid timezone/i,
    );
  });

  it("generateRandomNumber supports unique integers with capacity validation", () => {
    const lines = exec(generateRandomNumberCommand, {
      params: { type: "int", min: "1", max: "3", count: "3", unique: "yes" },
    }).output.split("\n");
    assert.equal(lines.length, 3);
    assert.deepEqual(lines.map(Number).sort((a, b) => a - b), [1, 2, 3]);

    assert.throws(
      () =>
        exec(generateRandomNumberCommand, {
          params: { type: "int", min: "1", max: "3", count: "4", unique: "yes" },
        }),
      /only 3 distinct/i,
    );

    const hexLines = exec(generateRandomNumberCommand, {
      params: { type: "hex", min: "a", max: "c", count: "3", unique: "yes" },
      settings: { ...DEFAULT_SETTINGS, insertUppercaseHexNumbers: true },
    }).output.split("\n");
    assert.deepEqual(hexLines.sort(), ["A", "B", "C"]);
  });

  it("generateRandomFromList supports line delimiter preserving commas inside items", () => {
    const raw = "Smith, Ana\nDoe, Jane";
    const lines = exec(generateRandomFromListCommand, {
      params: { items: raw, count: "10", delimiter: "line" },
    }).output.split("\n");
    assert.equal(lines.length, 10);
    for (const item of lines) {
      assert.ok(item === "Smith, Ana" || item === "Doe, Jane", `unexpected item: ${item}`);
    }
  });

  it("generateFakePerson supports coherent recordCsv and recordJson modes", () => {
    const jsonOut = exec(generateFakePersonCommand, {
      params: { field: "recordJson", gender: "female", count: "5", locale: "en" },
    }).output;
    const records = JSON.parse(jsonOut);
    assert.equal(records.length, 5);
    for (const r of records) {
      assert.equal(r.gender, "female");
      assert.equal(r.fullName, `${r.firstName} ${r.lastName}`);
      assert.ok(r.title.length > 0);
    }

    const csvLines = exec(generateFakePersonCommand, {
      params: { field: "recordCsv", gender: "any", count: "4", locale: "ru" },
    }).output.split("\n");
    assert.equal(csvLines[0], "title,firstName,lastName,fullName,gender");
    assert.equal(csvLines.length, 5);
    for (const line of csvLines.slice(1)) {
      const [title, firstName, lastName, fullName, gender] = line.split(",");
      assert.ok(title.length > 0);
      assert.equal(fullName, `${firstName} ${lastName}`);
      assert.ok(gender === "male" || gender === "female");
    }
  });

  it("generateFakeLocation supports coherent recordCsv and recordJson modes from built-in city table", () => {
    const cityMap = new Map(COHERENT_CITIES.map((c) => [c.city, c]));
    const jsonRecords = JSON.parse(
      exec(generateFakeLocationCommand, { params: { field: "recordJson", count: "8" } }).output,
    );
    assert.equal(jsonRecords.length, 8);
    for (const r of jsonRecords) {
      const expected = cityMap.get(r.city);
      assert.ok(expected, `unknown city: ${r.city}`);
      assert.deepEqual(r, expected);
    }

    const csvLines = exec(generateFakeLocationCommand, {
      params: { field: "recordCsv", count: "5" },
    }).output.split("\n");
    assert.equal(csvLines[0], "city,country,countryCode,latitude,longitude");
    assert.equal(csvLines.length, 6);
    for (const line of csvLines.slice(1)) {
      const [city, country, countryCode, latStr, lonStr] = line.split(",");
      const expected = cityMap.get(city);
      assert.ok(expected, `unknown city: ${city}`);
      assert.equal(country, expected.country);
      assert.equal(countryCode, expected.countryCode);
      assert.equal(Number(latStr), Number(expected.latitude.toFixed(4)));
      assert.equal(Number(lonStr), Number(expected.longitude.toFixed(4)));
    }
  });

  it("generateFakeInternet supports emailDomain and strips leading @", () => {
    for (const domainInput of ["example.test", "@example.test", "@@example.test"]) {
      const lines = exec(generateFakeInternetCommand, {
        params: { field: "email", count: "5", emailDomain: domainInput },
      }).output.split("\n");
      assert.equal(lines.length, 5);
      for (const email of lines) {
        assert.ok(email.endsWith("@example.test"), `expected @example.test, got ${email}`);
      }
    }
  });

  it("generateFakeDateTime supports startDate, endDate, and excludeWeekdays with validation", () => {
    const dates = exec(generateFakeDateTimeCommand, {
      params: {
        field: "date",
        count: "30",
        startDate: "2026-01-01",
        endDate: "2026-01-31",
        excludeWeekdays: "sat,sun",
      },
    }).output.split("\n");
    assert.equal(dates.length, 30);
    for (const d of dates) {
      assert.ok(d >= "2026-01-01" && d <= "2026-01-31", `out of range: ${d}`);
      const dow = new Date(`${d}T00:00:00Z`).getUTCDay();
      assert.ok(dow !== 0 && dow !== 6, `excluded weekend day generated: ${d} (dow=${dow})`);
    }

    const numericExcluded = exec(generateFakeDateTimeCommand, {
      params: {
        field: "date",
        count: "20",
        startDate: "2026-01-01",
        endDate: "2026-01-10",
        excludeWeekdays: "0,6",
      },
    }).output.split("\n");
    for (const d of numericExcluded) {
      const dow = new Date(`${d}T00:00:00Z`).getUTCDay();
      assert.ok(dow >= 1 && dow <= 5, `excluded day generated: ${d}`);
    }

    // 2026-01-03 is Saturday, 2026-01-04 is Sunday
    assert.throws(
      () =>
        exec(generateFakeDateTimeCommand, {
          params: { field: "date", count: "1", startDate: "2026-01-03", endDate: "2026-01-04", excludeWeekdays: "sat,sun" },
        }),
      /no valid days/i,
    );
    assert.throws(
      () =>
        exec(generateFakeDateTimeCommand, {
          params: { field: "date", count: "1", startDate: "2026-01-10", endDate: "2026-01-01" },
        }),
      /on or before/i,
    );
    assert.throws(
      () =>
        exec(generateFakeDateTimeCommand, {
          params: { field: "date", count: "1", excludeWeekdays: "0,1,2,3,4,5,6" },
        }),
      /at least one weekday/i,
    );
  });

  it("generateFakeThingsText supports maxChars trimming cleanly on word boundaries", () => {
    for (const field of ["word", "sentence", "paragraph", "loremSentence", "loremParagraph"]) {
      const maxChars = 40;
      const out = exec(generateFakeThingsTextCommand, {
        params: { field, count: "3", maxChars: String(maxChars) },
      }).output;
      assert.ok(out.length <= maxChars, `${field} exceeded maxChars (${out.length} > ${maxChars}): ${out}`);
      assert.equal(out, out.trimEnd());
    }
    assert.throws(
      () => exec(generateFakeThingsTextCommand, { params: { field: "sentence", count: "1", maxChars: "-5" } }),
      /non-negative/i,
    );
  });

  it("spreadPaste supports placement, placementSeparator, and line count mismatch warnings", () => {
    const mismatchOnce = exec(spreadPasteCommand, {
      input: "one\ntwo\nthree",
      clipboard: "A\nB",
      params: { mode: "once", emptyLines: "include", placement: "prefix", placementSeparator: ": " },
    });
    assert.equal(mismatchOnce.output, "A: one\nB: two\nthree");
    assert.match(mismatchOnce.warning ?? "", /mismatch/i);
    assert.match(mismatchOnce.warning ?? "", /3 input.*2 clipboard/i);

    const suffixRes = exec(spreadPasteCommand, {
      input: "one\ntwo",
      clipboard: " [1]\n [2]",
      params: { mode: "once", emptyLines: "include", placement: "suffix", placementSeparator: "" },
    });
    assert.equal(suffixRes.output, "one [1]\ntwo [2]");
    assert.equal(suffixRes.warning, undefined);

    const mismatchRepeat = exec(spreadPasteCommand, {
      input: "1\n2\n3",
      clipboard: "X\nY",
      params: { mode: "repeat", emptyLines: "include", placement: "replace" },
    });
    assert.equal(mismatchRepeat.output, "X\nY\nX");
    assert.match(mismatchRepeat.warning ?? "", /mismatch/i);

    const extraClip = exec(spreadPasteCommand, {
      input: "1\n2",
      clipboard: "X\nY\nZ",
      params: { mode: "once", emptyLines: "include", placement: "replace" },
    });
    assert.equal(extraClip.output, "X\nY");
    assert.match(extraClip.warning ?? "", /mismatch/i);
  });

  it("A81: spreadPaste supports strictLineMatch and reports matched/unmatched pairs", () => {
    const strictParam = spreadPasteCommand.parameters.find((p) => p.name === "strictLineMatch");
    assert.ok(strictParam);
    assert.equal(strictParam.inline, false);
    assert.equal(strictParam.defaultValue, "no");

    // Preview shows 2 matched pairs + 3rd unmatched target line (non-strict keeps existing warning/repeat)
    const previewOnce = exec(spreadPasteCommand, {
      input: "t1\nt2\nt3",
      clipboard: "s1\ns2",
      params: { mode: "once", emptyLines: "include" }, // strictLineMatch omitted -> defaults to off
    });
    assert.equal(previewOnce.output, "s1\ns2\nt3");
    assert.match(previewOnce.warning ?? "", /mismatch/i);
    assert.equal(previewOnce.report, "1: t1 <-> s1\n2: t2 <-> s2\n3: t3 <-> (unmatched)");

    const previewRepeat = exec(spreadPasteCommand, {
      input: "t1\nt2\nt3",
      clipboard: "s1\ns2",
      params: { mode: "repeat", emptyLines: "include" },
    });
    assert.equal(previewRepeat.output, "s1\ns2\ns1");
    assert.match(previewRepeat.warning ?? "", /repeated/i);
    assert.equal(previewRepeat.report, "1: t1 <-> s1\n2: t2 <-> s2\n3: t3 <-> (unmatched)");

    // Strict mode blocks mismatch in both directions, even in Repeat mode
    assert.throws(
      () =>
        exec(spreadPasteCommand, {
          input: "t1\nt2\nt3",
          clipboard: "s1\ns2",
          params: { mode: "repeat", emptyLines: "include", strictLineMatch: "yes" },
        }),
      /Line count mismatch: 3 input line\(s\) vs 2 clipboard line\(s\)\.\n1: t1 <-> s1\n2: t2 <-> s2\n3: t3 <-> \(unmatched\)/,
    );
    assert.throws(
      () =>
        exec(spreadPasteCommand, {
          input: "t1\nt2",
          clipboard: "s1\ns2\ns3",
          params: { mode: "once", emptyLines: "include", strictLineMatch: "yes" },
        }),
      /Line count mismatch: 2 input line\(s\) vs 3 clipboard line\(s\)\.\n1: t1 <-> s1\n2: t2 <-> s2\n3: \(unmatched\) <-> s3/,
    );

    // skipEmpty applies ONLY to source (clipboard), not target
    assert.throws(
      () =>
        exec(spreadPasteCommand, {
          input: "t1\n\nt3",
          clipboard: "s1\n\ns2\n",
          params: { mode: "once", emptyLines: "skip", strictLineMatch: "yes" },
        }),
      /3 input line\(s\) vs 2 clipboard line\(s\)/,
    );

    // Strict mode succeeds with matching counts after EOL normalization, single trailing newline strip, and source skipEmpty
    const matched = exec(spreadPasteCommand, {
      input: "t1\r\nt2\r\n",
      clipboard: "s1\r\n\r\ns2\r\n",
      params: { mode: "repeat", emptyLines: "skip", strictLineMatch: "yes" },
    });
    assert.equal(matched.output, "s1\r\ns2\r\n");
    assert.equal(matched.warning, undefined);
    assert.equal(matched.report, undefined);

    // Empty clipboard with skipEmpty and strictLineMatch throws on non-empty target
    assert.throws(
      () =>
        exec(spreadPasteCommand, {
          input: "t1\nt2",
          clipboard: "\n\n",
          params: { mode: "once", emptyLines: "skip", strictLineMatch: "yes" },
        }),
      /2 input line\(s\) vs 0 clipboard line\(s\)/,
    );

    // Equal counts producing empty output still succeed cleanly (passed to Step 1 empty-output guard)
    const equalEmpty = exec(spreadPasteCommand, {
      input: "",
      clipboard: "",
      params: { mode: "once", emptyLines: "include", strictLineMatch: "yes" },
    });
    assert.equal(equalEmpty.output, "");
    assert.equal(equalEmpty.warning, undefined);
  });
});
