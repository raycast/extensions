const { describe, it } = require("node:test");
const assert = require("node:assert/strict");

const { runDefinition } = require("../src/lib/execute.ts");
const { formatContentAsTableCommand } = require("../src/lib/registry/format/formatContentAsTable.ts");
const { toggleQuotesBracketsCommand } = require("../src/lib/registry/format/toggleQuotesBrackets.ts");
const { affixLinesCommand } = require("../src/lib/registry/format/affixLines.ts");
const { csvColumnsCommand } = require("../src/lib/registry/format/csvColumns.ts");
const { splitLinesCommand } = require("../src/lib/registry/joinSplit/splitLines.ts");
const { convertDataTypesCommand } = require("../src/lib/registry/convert/convertDataTypes.ts");
const { markdownToolsCommand } = require("../src/lib/registry/convert/markdownTools.ts");
const { auditTable } = require("../src/lib/transforms/csv.ts");
const { DEFAULT_SETTINGS } = require("../src/lib/types.ts");

function run(cmd, input, params = {}) {
  return runDefinition(cmd, { input, clipboard: "", params, settings: DEFAULT_SETTINGS });
}

function assertInlineFalse(cmd, paramName, expectedDefault) {
  const param = cmd.parameters.find((p) => p.name === paramName);
  assert.ok(param, `Missing param ${paramName} on ${cmd.id}`);
  assert.equal(param.inline, false, `${cmd.id}.${paramName} must have inline: false`);
  if (expectedDefault !== undefined) {
    assert.equal(param.defaultValue, expectedDefault, `${cmd.id}.${paramName} default mismatch`);
  }
}

describe("A47: Format as Table (transpose & raggedPolicy)", () => {
  it("marks transpose and raggedPolicy inline: false with safe defaults", () => {
    assertInlineFalse(formatContentAsTableCommand, "transpose", "no");
    assertInlineFalse(formatContentAsTableCommand, "raggedPolicy", "pad");
  });

  it("transposes rows and columns and pads ragged rows by default", () => {
    const input = "a|b|c\n1|2";
    const res = run(formatContentAsTableCommand, input, {
      delimiter: "|",
      padding: "compact",
      transpose: "yes",
    });
    assert.equal(res.output, "a|1\nb|2\nc|");
  });

  it("throws clear error when raggedPolicy is error", () => {
    assert.throws(
      () =>
        run(formatContentAsTableCommand, "a|b\n1", {
          delimiter: "|",
          raggedPolicy: "error",
        }),
      /Ragged table row 2: expected 2 columns, got 1/,
    );
  });

  it("transposes markdown GFM tables", () => {
    const res = run(formatContentAsTableCommand, "k,v\na,1\nb,2", {
      delimiter: ",",
      padding: "markdown",
      transpose: "yes",
    });
    assert.equal(res.output, "| k   | a   | b   |\n| --- | --- | --- |\n| v   | 1   | 2   |");
  });
});

describe("A48: Toggle Quotes / Brackets (customOpen & customClose)", () => {
  it("marks customOpen and customClose inline: false", () => {
    assertInlineFalse(toggleQuotesBracketsCommand, "customOpen", "");
    assertInlineFalse(toggleQuotesBracketsCommand, "customClose", "");
  });

  it("wraps and unwraps complete matching custom pairs", () => {
    assert.equal(
      run(toggleQuotesBracketsCommand, "hello", { mode: "customPair", customOpen: "【", customClose: "】" }).output,
      "【hello】",
    );
    assert.equal(
      run(toggleQuotesBracketsCommand, "【hello】", { mode: "customPair", customOpen: "【", customClose: "】" }).output,
      "hello",
    );
  });

  it("does not unwrap incomplete or non-enclosing pairs", () => {
    assert.equal(
      run(toggleQuotesBracketsCommand, "【hello", { customOpen: "【", customClose: "】" }).output,
      "【【hello】",
    );
    assert.equal(
      run(toggleQuotesBracketsCommand, "【a】 and 【b】", { customOpen: "【", customClose: "】" }).output,
      "【【a】 and 【b】】",
    );
  });

  it("requires both custom delimiters when either is set", () => {
    assert.throws(
      () => run(toggleQuotesBracketsCommand, "hi", { customOpen: "【" }),
      /Both Custom Opening and Custom Closing/,
    );
  });
});

describe("A50: Affix / Wrap Lines (skipEmptyLines)", () => {
  it("marks skipEmptyLines inline: false with default 'no'", () => {
    assertInlineFalse(affixLinesCommand, "skipEmptyLines", "no");
  });

  it("leaves empty and whitespace-only lines unmodified when enabled", () => {
    const input = "alpha\n\n   \nbeta";
    const skipped = run(affixLinesCommand, input, {
      mode: "prefix",
      prefix: "- ",
      skipEmptyLines: "yes",
    });
    assert.equal(skipped.output, "- alpha\n\n   \n- beta");

    const all = run(affixLinesCommand, input, {
      mode: "prefix",
      prefix: "- ",
    });
    assert.equal(all.output, "- alpha\n- \n-    \n- beta");
  });
});

describe("A54: Split Lines (byRegex & keepDelimiter)", () => {
  it("marks keepDelimiter inline: false with default 'no'", () => {
    assertInlineFalse(splitLinesCommand, "keepDelimiter", "no");
  });

  it("splits by regex with and without keeping delimiter", () => {
    assert.equal(
      run(splitLinesCommand, "a1b22c", { mode: "byRegex", value: "\\d+", keepDelimiter: "no" }).output,
      "a\nb\nc",
    );
    assert.equal(
      run(splitLinesCommand, "a1b22c", { mode: "byRegex", value: "\\d+", keepDelimiter: "yes" }).output,
      "a\n1\nb\n22\nc",
    );
  });

  it("handles zero-length regex near emoji without looping or splitting surrogates", () => {
    const res = run(splitLinesCommand, "😀x", { mode: "byRegex", value: "(?=.)" });
    assert.equal(res.output, "😀\nx");
  });

  it("rejects invalid regex patterns clearly", () => {
    assert.throws(() => run(splitLinesCommand, "abc", { mode: "byRegex", value: "[" }), /Invalid regex pattern/);
  });
});

describe("B24: Split Lines (boundedChunks)", () => {
  it("marks chunkUnit inline: false with default 'chars'", () => {
    assertInlineFalse(splitLinesCommand, "chunkUnit", "chars");
  });

  it("splits paragraphs into numbered chunks counting prefix inside budget", () => {
    const input = "First paragraph.\n\nSecond paragraph.\n\nThird paragraph.";
    const res = run(splitLinesCommand, input, {
      mode: "boundedChunks",
      value: "30",
      chunkUnit: "chars",
    });
    const chunks = res.output.split("\n\n");
    assert.equal(chunks.length, 3);
    assert.match(chunks[0], /^\[1\/3\] First paragraph\.$/);
    assert.match(chunks[1], /^\[2\/3\] Second paragraph\.$/);
    assert.match(chunks[2], /^\[3\/3\] Third paragraph\.$/);
    for (const chunk of chunks) {
      assert.ok(chunk.length <= 30, `Chunk exceeded budget: "${chunk}" (${chunk.length})`);
    }
  });

  it("respects UTF-8 byte budget for Persian text and keeps fenced code blocks intact", () => {
    const code = "```js\nconst veryLongVariableName = 123456;\n```";
    const res = run(splitLinesCommand, `سلام دنیا\n\n${code}\n\nبدرود`, {
      mode: "boundedChunks",
      value: "25",
      chunkUnit: "bytes",
    });
    assert.ok(res.output.includes(code), "Fenced code block must not be split");
    assert.match(res.warning ?? "", /fenced code blocks exceeded/i);
  });
});

describe("B15: CSV Column Tools (fillDown)", () => {
  it("marks groupColumn inline: false with default ''", () => {
    assertInlineFalse(csvColumnsCommand, "groupColumn", "");
  });

  it("fills down empty cells and stops at empty lines", () => {
    const input = [
      "group,owner,item",
      "A,Alice,x",
      ", ,y",
      ",,",
      ",Bob,z",
      ",,w",
    ].join("\n");
    const res = run(csvColumnsCommand, input, { operation: "fillDown", columns: "group,owner" });
    assert.equal(
      res.output,
      [
        "group,owner,item",
        "A,Alice,x",
        "A,Alice,y",
        ",,",
        ",Bob,z",
        ",Bob,w",
      ].join("\n"),
    );
  });

  it("stops fillDown when groupColumn changes", () => {
    const input = [
      "dept,manager,member",
      "eng,Sara,Ali",
      ",,Mina",
      "sales,,Reza",
      ",,Omid",
    ].join("\n");
    const res = run(csvColumnsCommand, input, {
      operation: "fillDown",
      columns: "manager",
      groupColumn: "dept",
    });
    assert.equal(
      res.output,
      [
        "dept,manager,member",
        "eng,Sara,Ali",
        ",Sara,Mina",
        "sales,,Reza",
        ",,Omid",
      ].join("\n"),
    );
  });
});

describe("N04: Table Audit (auditTable & csvColumns audit mode)", () => {
  it("detects empty columns, ragged rows, inconsistent types, and leading-zero IDs with 1-based rows", () => {
    const csv = [
      "id,amount,notes,tag",
      "0012,100,,a",
      "0013,two,,b",
      "0014,200,",
    ].join("\n");

    const audit = auditTable(csv);
    assert.equal(audit.dataRowCount, 3);
    assert.ok(audit.issues.some((i) => i.kind === "raggedRow" && i.rowNumbers.includes(4)));
    assert.ok(audit.issues.some((i) => i.kind === "emptyColumn" && i.columnName === "notes"));
    assert.ok(audit.issues.some((i) => i.kind === "inconsistentType" && i.columnName === "amount"));
    assert.ok(audit.issues.some((i) => i.kind === "leadingZeroId" && i.columnName === "id"));

    const cmdRes = run(csvColumnsCommand, csv, { operation: "audit" });
    assert.match(cmdRes.output, /Row 4: expected 4 columns, found 3/);
    assert.match(cmdRes.output, /Column 3 \(notes\): completely empty/);
    assert.match(cmdRes.output, /Column 2 \(amount\): inconsistent types/);
    assert.match(cmdRes.output, /leading-zero ID\(s\)/i);
    assert.ok(csvColumnsCommand.keywords.includes("audit"));
  });

  it("reports clean tables with no issues", () => {
    const clean = "id,score\n1,10\n2,20";
    const audit = auditTable(clean);
    assert.equal(audit.issues.length, 0);
    assert.match(audit.output, /No issues found/);
  });
});

describe("A45: Convert Data Types (customNullValues)", () => {
  it("marks customNullValues inline: false with default ''", () => {
    assertInlineFalse(convertDataTypesCommand, "customNullValues", "");
  });

  it("maps global and per-column custom null tokens while preserving numeric 0", () => {
    const csv = "price,status,count\n0,active,N/A\nN/A,TBD,5\n12,ok,-";
    const res = run(convertDataTypesCommand, csv, {
      inputFormat: "csv",
      schema: "price:number,status:string,count:number",
      onError: "strict",
      customNullValues: "N/A,status:TBD,count:-",
    });
    assert.deepEqual(JSON.parse(res.output), [
      { price: 0, status: "active", count: null },
      { price: null, status: null, count: 5 },
      { price: 12, status: "ok", count: null },
    ]);
  });
});

describe("A44: Markdown Tools (codeLanguage & stripFences)", () => {
  it("marks codeLanguage and stripFences inline: false with safe defaults", () => {
    assertInlineFalse(markdownToolsCommand, "codeLanguage", "");
    assertInlineFalse(markdownToolsCommand, "stripFences", "no");
  });

  it("filters extracted code blocks by language and respects stripFences", () => {
    const md = [
      "```bash",
      "echo one",
      "```",
      "",
      "```python",
      "print(2)",
      "```",
      "",
      "```js",
      "console.log(3);",
      "```",
    ].join("\n");

    const kept = run(markdownToolsCommand, md, {
      mode: "extractCodeBlocks",
      codeLanguage: "bash,python",
      stripFences: "no",
    });
    assert.equal(kept.output, "```bash\necho one\n```\n\n```python\nprint(2)\n```");

    const stripped = run(markdownToolsCommand, md, {
      mode: "extractCodeBlocks",
      codeLanguage: "bash,python",
      stripFences: "yes",
    });
    assert.equal(stripped.output, "echo one\n\nprint(2)");

    // Legacy omitted stripFences preserves existing inner-only output
    const legacy = run(markdownToolsCommand, md, { mode: "extractCodeBlocks" });
    assert.equal(legacy.output, "echo one\n\nprint(2)\n\nconsole.log(3);");
  });
});
