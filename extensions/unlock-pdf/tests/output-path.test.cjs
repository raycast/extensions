const assert = require("node:assert/strict");
const path = require("node:path");
const { test } = require("node:test");
const { loadTypescript } = require("./load-typescript.cjs");

for (const [platform, paths, input] of [
  ["macOS", path.posix, "/tmp/Bank statement.v2.PDF"],
  ["Windows", path.win32, "C:\\Documents\\Bank statement.v2.PDF"],
]) {
  test(`${platform}: default and custom suffixes preserve the directory and extension; blank keeps the input path`, () => {
    const { getOutputPath } = loadTypescript("src/lib/output-path.ts", { path: paths });
    const directory = paths.dirname(input);
    assert.equal(getOutputPath(input), paths.join(directory, "Bank statement.v2-unlocked.PDF"));
    assert.equal(getOutputPath(input, "-open"), paths.join(directory, "Bank statement.v2-open.PDF"));
    assert.equal(getOutputPath(input, ""), input);
    assert.equal(getOutputPath(input, " (unlocked)"), paths.join(directory, "Bank statement.v2 (unlocked).PDF"));
  });
}

test("suffixes cannot change the output directory or include invalid filename characters", () => {
  const { getOutputPath } = loadTypescript("src/lib/output-path.ts");
  for (const suffix of ["/../elsewhere", "\\elsewhere", ":stream", "?", "*", "\0", "\n"]) {
    assert.throws(() => getOutputPath("/tmp/Bank.pdf", suffix), /Output Filename Suffix/);
  }
});
