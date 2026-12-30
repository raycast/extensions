const { describe, it } = require("node:test");
const assert = require("node:assert/strict");

const { runDefinition } = require("../src/lib/execute.ts");
const { DEFAULT_SETTINGS } = require("../src/lib/types.ts");
const { insertLineNumbersCommand } = require("../src/lib/registry/generate/insertLineNumbers.ts");
const { insertNumberSequenceCommand } = require("../src/lib/registry/generate/insertNumberSequence.ts");
const { generateRandomNumberCommand } = require("../src/lib/registry/generate/generateRandomNumber.ts");
const { generateRandomStringCommand } = require("../src/lib/registry/generate/generateRandomString.ts");
const { generateRandomFromListCommand } = require("../src/lib/registry/generate/generateRandomFromList.ts");
const { generateFakeThingsTextCommand } = require("../src/lib/registry/generateFake/thingsText.ts");
const { generateIdsCommand } = require("../src/lib/registry/generate/generateIds.ts");
const { repeatTextCommand } = require("../src/lib/registry/case/repeatText.ts");
const { estimateCommandOutputSize, LARGE_OUTPUT_WARNING_BYTES } = require("../src/lib/outputEstimate.ts");

function exec(command, { input = "", clipboard = "", params = {}, settings = DEFAULT_SETTINGS } = {}) {
  return runDefinition(command, { input, clipboard, params, settings });
}

describe("Wave A parameter invariants", () => {
  it("marks every new secondary parameter inline: false and preserves Random Number / Random String titles", () => {
    assert.equal(generateRandomNumberCommand.title, "Random Number");
    assert.equal(generateRandomStringCommand.title, "Random String");

    const checks = [
      [insertLineNumbersCommand, "formatTemplate"],
      [insertNumberSequenceCommand, "endValue"],
      [generateRandomNumberCommand, "decimals"],
      [generateRandomStringCommand, "customAlphabet"],
      [generateRandomFromListCommand, "uniqueMode"],
      [generateFakeThingsTextCommand, "exactWordCount"],
    ];
    for (const [cmd, name] of checks) {
      const param = cmd.parameters.find((p) => p.name === name);
      assert.ok(param, `${cmd.id} missing ${name}`);
      assert.equal(param.inline, false, `${cmd.id}.${name} must have inline: false`);
    }
  });
});

describe("A66 insertLineNumbers formatTemplate", () => {
  it("supports {n} placeholder templates and plain suffix separators", () => {
    assert.equal(
      exec(insertLineNumbersCommand, {
        input: "alpha\nbeta",
        params: { style: "plain", start: "1", step: "1", formatTemplate: "{n}) " },
      }).output,
      "1) alpha\n2) beta",
    );
    assert.equal(
      exec(insertLineNumbersCommand, {
        input: "alpha\nbeta",
        params: { style: "plain", start: "1", step: "1", formatTemplate: "{n}. " },
      }).output,
      "1. alpha\n2. beta",
    );
    assert.equal(
      exec(insertLineNumbersCommand, {
        input: "alpha\nbeta",
        params: { style: "padded", start: "9", step: "1", formatTemplate: "[{n}] " },
      }).output,
      "[09] alpha\n[10] beta",
    );
    // Suffix without {n} appends after number
    assert.equal(
      exec(insertLineNumbersCommand, {
        input: "alpha\nbeta",
        params: { style: "plain", start: "1", step: "1", formatTemplate: ": " },
      }).output,
      "1: alpha\n2: beta",
    );
    // Skipped empty lines remain untouched
    assert.equal(
      exec(insertLineNumbersCommand, {
        input: "alpha\n\nbeta",
        params: { style: "plain", start: "1", step: "1", skipEmpty: "yes", formatTemplate: "{n}) " },
      }).output,
      "1) alpha\n\n2) beta",
    );
    // Empty formatTemplate preserves default behavior
    assert.equal(
      exec(insertLineNumbersCommand, {
        input: "alpha\nbeta",
        params: { style: "plain", start: "1", step: "1", formatTemplate: "" },
      }).output,
      "1 alpha\n2 beta",
    );
  });
});

describe("A67 insertNumberSequence endValue", () => {
  it("stops cleanly at endValue overriding default count and handles negative steps", () => {
    assert.equal(
      exec(insertNumberSequenceCommand, {
        params: { base: "decimal", start: "1", count: "10", step: "1", endValue: "12" },
      }).output,
      Array.from({ length: 12 }, (_, i) => String(i + 1)).join("\n"),
    );
    assert.equal(
      exec(insertNumberSequenceCommand, {
        params: { base: "decimal", start: "1", step: "3", endValue: "9" },
      }).output,
      "1\n4\n7",
    );
    assert.equal(
      exec(insertNumberSequenceCommand, {
        params: { base: "decimal", start: "10", step: "-3", endValue: "4" },
      }).output,
      "10\n7\n4",
    );
    assert.equal(
      exec(insertNumberSequenceCommand, {
        params: { base: "decimal", start: "1", step: "1", endValue: "10.5" },
      }).output,
      Array.from({ length: 10 }, (_, i) => String(i + 1)).join("\n"),
    );
    assert.equal(
      exec(insertNumberSequenceCommand, {
        params: { base: "hex", start: "a", step: "2", endValue: "10" },
        settings: { ...DEFAULT_SETTINGS, insertUppercaseHexNumbers: true },
      }).output,
      "A\nC\nE\n10",
    );
    assert.equal(
      exec(insertNumberSequenceCommand, {
        params: { base: "roman", start: "1", step: "1", endValue: "4" },
      }).output,
      "I\nII\nIII\nIV",
    );
  });

  it("rejects mismatched step direction and ranges exceeding MAX_GENERATED_COUNT", () => {
    assert.throws(
      () =>
        exec(insertNumberSequenceCommand, {
          params: { base: "decimal", start: "10", step: "1", endValue: "1" },
        }),
      /negative step/i,
    );
    assert.throws(
      () =>
        exec(insertNumberSequenceCommand, {
          params: { base: "decimal", start: "1", step: "-1", endValue: "10" },
        }),
      /positive step/i,
    );
    assert.throws(
      () =>
        exec(insertNumberSequenceCommand, {
          params: { base: "decimal", start: "1", step: "1", endValue: "5000" },
        }),
      /maximum/i,
    );
  });
});

describe("A71 generateRandomNumber decimals precision", () => {
  it("formats floats with exact fixed decimal precision and supports unique sampling", () => {
    const fixed = exec(generateRandomNumberCommand, {
      params: { type: "float", min: "1.0", max: "2.0", count: "20", decimals: "2" },
    }).output.split("\n");
    assert.equal(fixed.length, 20);
    for (const s of fixed) {
      assert.match(s, /^\d+\.\d{2}$/);
      const v = Number(s);
      assert.ok(v >= 1.0 && v <= 2.0);
    }

    const uniqueFixed = exec(generateRandomNumberCommand, {
      params: { type: "float", min: "1.0", max: "1.2", count: "3", decimals: "1", unique: "yes" },
    }).output.split("\n");
    assert.deepEqual(uniqueFixed.sort(), ["1.0", "1.1", "1.2"]);

    // Handles negative ranges without -0.0
    const neg = exec(generateRandomNumberCommand, {
      params: { type: "float", min: "-0.1", max: "0.1", count: "3", decimals: "1", unique: "yes" },
    }).output.split("\n");
    assert.deepEqual(neg.sort(), ["-0.1", "0.0", "0.1"]);

    // Capacity validation
    assert.throws(
      () =>
        exec(generateRandomNumberCommand, {
          params: { type: "float", min: "1.0", max: "1.2", count: "4", decimals: "1", unique: "yes" },
        }),
      /only 3 distinct/i,
    );
    // No representable value inside interval at requested precision
    assert.throws(
      () =>
        exec(generateRandomNumberCommand, {
          params: { type: "float", min: "1.01", max: "1.09", count: "1", decimals: "1" },
        }),
      /No values with 1 decimal place/i,
    );
    // Rejects negative or out-of-range decimals
    assert.throws(
      () =>
        exec(generateRandomNumberCommand, {
          params: { type: "float", min: "0", max: "1", count: "1", decimals: "-1" },
        }),
      /integer between 0 and 20/i,
    );
  });
});

describe("A72 generateRandomString customAlphabet", () => {
  it("uses customAlphabet (including Unicode code points) and applies exclude", () => {
    const out = exec(generateRandomStringCommand, {
      params: { customAlphabet: "AB12", minLength: "20", count: "5" },
    }).output.split("\n");
    assert.equal(out.length, 5);
    for (const s of out) {
      assert.match(s, /^[AB12]{20}$/);
    }

    const excluded = exec(generateRandomStringCommand, {
      params: { customAlphabet: "ABC123", exclude: "123", minLength: "12", count: "4" },
    }).output.split("\n");
    for (const s of excluded) {
      assert.match(s, /^[ABC]{12}$/);
    }

    const unicodeOut = exec(generateRandomStringCommand, {
      params: { customAlphabet: "اب😀", minLength: "10", count: "3" },
    }).output.split("\n");
    for (const s of unicodeOut) {
      const cps = Array.from(s);
      assert.equal(cps.length, 10);
      assert.ok(cps.every((c) => ["ا", "ب", "😀"].includes(c)));
    }

    assert.throws(
      () =>
        exec(generateRandomStringCommand, {
          params: { customAlphabet: "abc", exclude: "cba", minLength: "4", count: "1" },
        }),
      /Exclusions remove every available character/,
    );
  });
});

describe("A73 generateRandomFromList uniqueMode", () => {
  it("supports uniqueRow (positional) vs uniqueValue (deduplicated) with capacity validation", () => {
    // 3 rows total, 2 distinct values ("a", "b")
    const raw = "a, a, b";

    const rows = exec(generateRandomFromListCommand, {
      params: { items: raw, count: "3", uniqueMode: "uniqueRow" },
    }).output.split("\n");
    assert.deepEqual(rows.sort(), ["a", "a", "b"]);

    assert.throws(
      () =>
        exec(generateRandomFromListCommand, {
          params: { items: raw, count: "4", uniqueMode: "uniqueRow" },
        }),
      /only 3 available/i,
    );

    const vals = exec(generateRandomFromListCommand, {
      params: { items: raw, count: "2", uniqueMode: "uniqueValue" },
    }).output.split("\n");
    assert.deepEqual(vals.sort(), ["a", "b"]);

    assert.throws(
      () =>
        exec(generateRandomFromListCommand, {
          params: { items: raw, count: "3", uniqueMode: "uniqueValue" },
        }),
      /only 2 distinct values available/i,
    );

    // Default none mode allows repeats beyond capacity
    const repeated = exec(generateRandomFromListCommand, {
      params: { items: raw, count: "5", uniqueMode: "none" },
    }).output.split("\n");
    assert.equal(repeated.length, 5);
  });
});

describe("A78 generateFakeThingsText exactWordCount", () => {
  it("generates exact word counts and warns when conflicting with maxChars", () => {
    for (const field of ["loremParagraph", "sentence", "color", "food", "animal", "word"]) {
      const res = exec(generateFakeThingsTextCommand, {
        params: { field, count: "1", exactWordCount: "7" },
      });
      const words = res.output.trim().split(/\s+/);
      assert.equal(words.length, 7, `${field} expected 7 words, got "${res.output}"`);
      assert.equal(res.warning, undefined);
    }

    const conflict = exec(generateFakeThingsTextCommand, {
      params: { field: "loremParagraph", count: "1", exactWordCount: "20", maxChars: "15" },
    });
    assert.ok(conflict.output.length <= 15);
    assert.ok(conflict.warning);
    assert.match(conflict.warning, /conflicts with Max Characters/i);

    assert.throws(
      () =>
        exec(generateFakeThingsTextCommand, {
          params: { field: "word", count: "1", exactWordCount: "-2" },
        }),
      /non-negative/i,
    );
  });
});

describe("B48 estimateCommandOutputSize", () => {
  it("estimates repeatText exactly and warns only when large", () => {
    const small = estimateCommandOutputSize(repeatTextCommand, "hi", { repeatCount: "3", separator: "-" });
    assert.ok(small);
    assert.equal(small.exact, true);
    assert.equal(small.bytes, 8); // "hi-hi-hi"
    assert.equal(small.lines, 1);
    assert.equal(small.sample, "hi-hi-hi");
    assert.equal(small.warning, undefined);

    const largeInput = "x".repeat(2000);
    const large = estimateCommandOutputSize(repeatTextCommand, largeInput, { repeatCount: "40", separator: "\n" });
    assert.ok(large);
    assert.equal(large.exact, true);
    assert.ok(large.bytes > LARGE_OUTPUT_WARNING_BYTES);
    assert.equal(large.lines, 40);
    assert.ok(large.warning);
    assert.ok(large.sample.length <= 125);
  });

  it("estimates generators accurately and returns null for unsupported commands", () => {
    const randStr = estimateCommandOutputSize(generateRandomStringCommand, "", {
      minLength: "16",
      maxLength: "",
      count: "5",
    });
    assert.ok(randStr);
    assert.equal(randStr.exact, true);
    assert.equal(randStr.bytes, 5 * 16 + 4);
    assert.equal(randStr.lines, 5);
    assert.equal(randStr.warning, undefined);

    const randStrLarge = estimateCommandOutputSize(generateRandomStringCommand, "", {
      minLength: "1000",
      count: "100",
    });
    assert.ok(randStrLarge);
    assert.ok(randStrLarge.bytes > LARGE_OUTPUT_WARNING_BYTES);
    assert.ok(randStrLarge.warning);

    const randNum = estimateCommandOutputSize(generateRandomNumberCommand, "", {
      type: "float",
      min: "0",
      max: "100",
      count: "10",
      decimals: "2",
    });
    assert.ok(randNum);
    assert.equal(randNum.exact, false);
    assert.equal(randNum.lines, 10);
    assert.ok(randNum.bytes > 0);

    const seq = estimateCommandOutputSize(insertNumberSequenceCommand, "", {
      base: "decimal",
      start: "1",
      step: "1",
      endValue: "5",
      padWidth: "3",
    });
    assert.ok(seq);
    assert.equal(seq.exact, true);
    assert.equal(seq.lines, 5);
    assert.equal(seq.bytes, 5 * 3 + 4); // "001\n002\n003\n004\n005"

    const things = estimateCommandOutputSize(generateFakeThingsTextCommand, "", {
      field: "loremParagraph",
      count: "200",
    });
    assert.ok(things);
    assert.equal(things.exact, false);
    assert.ok(things.bytes > LARGE_OUTPUT_WARNING_BYTES);
    assert.ok(things.warning);

    const ids = estimateCommandOutputSize(generateIdsCommand, "", {
      type: "uuidV4",
      count: "10",
      prefix: "id_",
      separator: ",",
    });
    assert.ok(ids);
    assert.equal(ids.exact, true);
    assert.equal(ids.lines, 1);
    assert.equal(ids.bytes, 10 * (36 + 3) + 9);

    assert.equal(estimateCommandOutputSize(insertLineNumbersCommand, "a\nb", {}), null);
  });
});
