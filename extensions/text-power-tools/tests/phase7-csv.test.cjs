const { describe, it } = require("node:test");
const assert = require("node:assert/strict");

const {
  parseCsvRows,
  serializeCsvField,
  serializeCsvRows,
  transformCsvColumns,
} = require("../src/lib/transforms/csv.ts");
const { csvColumnsCommand } = require("../src/lib/registry/format/csvColumns.ts");
const { DEFAULT_SETTINGS } = require("../src/lib/types.ts");

function run(cmd, input, params = {}, settings = {}) {
  return cmd.execute({
    input,
    clipboard: "",
    params,
    settings: { ...DEFAULT_SETTINGS, ...settings },
  });
}

describe("Phase 7: RFC-4180 CSV serializer and column tools", () => {
  it("exports csvColumnsCommand with expected metadata", () => {
    assert.equal(csvColumnsCommand.id, "textPowerTools.csvColumns");
    assert.equal(csvColumnsCommand.cliName, "cmd-csv-columns");
    assert.equal(csvColumnsCommand.title, "CSV Column Tools");
    assert.equal(csvColumnsCommand.category, "Format");
    assert.equal(csvColumnsCommand.kind, "transform");
    assert.equal(csvColumnsCommand.lineBased, false);
  });

  it("serializes fields per RFC-4180 and preserves leading-zero strings", () => {
    assert.equal(serializeCsvField("0012"), "0012");
    assert.equal(serializeCsvField("plain"), "plain");
    assert.equal(serializeCsvField("Doe, John"), '"Doe, John"');
    assert.equal(serializeCsvField('said "hi"'), '"said ""hi"""');
    assert.equal(serializeCsvField("line1\nline2"), '"line1\nline2"');
    assert.equal(serializeCsvField("line1\r\nline2"), '"line1\r\nline2"');
  });

  it("round-trips RFC-4180 CSV containing commas, embedded newlines, double quotes, and leading zeros after reorder", () => {
    const originalRows = [
      ["code", "name", "note"],
      ["0012", "Doe, John", 'line1\nline2 "quoted"'],
      ["0007", "Alice", 'has, comma and ""double""'],
      ["0100", "", "single"],
    ];
    const csv = serializeCsvRows(originalRows);
    const reordered = run(csvColumnsCommand, csv, {
      operation: "selectReorder",
      columns: "note,code,name",
    }).output;

    const reparsed = parseCsvRows(reordered).map((row) => row.fields);
    assert.deepEqual(reparsed, [
      ["note", "code", "name"],
      ['line1\nline2 "quoted"', "0012", "Doe, John"],
      ['has, comma and ""double""', "0007", "Alice"],
      ["single", "0100", ""],
    ]);
    assert.strictEqual(typeof reparsed[1][1], "string");
    assert.strictEqual(reparsed[1][1], "0012");
  });

  it("supports selectReorder by 1-based column number and header name", () => {
    const input = "id,name,role\n0012,Alice,admin\n0013,Bob,user";
    assert.equal(
      run(csvColumnsCommand, input, { operation: "selectReorder", columns: "3,1" }).output,
      "role,id\nadmin,0012\nuser,0013",
    );
    assert.equal(
      run(csvColumnsCommand, input, { operation: "selectReorder", columns: "name, id" }).output,
      "name,id\nAlice,0012\nBob,0013",
    );
    assert.throws(
      () => run(csvColumnsCommand, input, { operation: "selectReorder", columns: "missing" }),
      /Unknown CSV column/,
    );
    assert.throws(
      () => run(csvColumnsCommand, input, { operation: "selectReorder", columns: "4" }),
      /Unknown CSV column/,
    );
  });

  it("supports remove by header name or 1-based number", () => {
    const input = "id,name,note\n0012,Alice,\"a,b\"\n0013,Bob,c";
    assert.equal(
      run(csvColumnsCommand, input, { operation: "remove", columns: "name" }).output,
      'id,note\n0012,"a,b"\n0013,c',
    );
    assert.equal(
      run(csvColumnsCommand, input, { operation: "remove", columns: "1,3" }).output,
      "name\nAlice\nBob",
    );
    assert.throws(
      () => run(csvColumnsCommand, input, { operation: "remove", columns: "1,2,3" }),
      /Cannot remove all/,
    );
  });

  it("supports rename by header name or 1-based number without altering data values", () => {
    const input = 'id,name,note\n"0012","Doe, John","line1\n""hi"""';
    const renamed = run(csvColumnsCommand, input, {
      operation: "rename",
      columns: "id=user_id, 3=comment",
    }).output;
    const reparsed = parseCsvRows(renamed).map((r) => r.fields);
    assert.deepEqual(reparsed, [
      ["user_id", "name", "comment"],
      ["0012", "Doe, John", 'line1\n"hi"'],
    ]);
    assert.throws(
      () => transformCsvColumns(input, "rename", "id"),
      /Invalid rename mapping/,
    );
    assert.throws(
      () => transformCsvColumns(input, "rename", "id="),
      /cannot be empty/,
    );
  });

  it("handles duplicate header names by requiring column numbers", () => {
    const input = "a,a,b\n1,2,3";
    assert.throws(() => transformCsvColumns(input, "selectReorder", "a"), /Duplicate column name/);
    assert.equal(transformCsvColumns(input, "selectReorder", "2,3"), "a,b\n2,3");
  });

  it("returns empty string for empty CSV input", () => {
    assert.equal(transformCsvColumns("", "selectReorder", "1"), "");
  });
});
