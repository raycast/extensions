// Deterministic source, documentation and privacy checks for both checkouts.
// Image review is still required: a chunk allowlist cannot judge the pixels.
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import ts from "typescript";

const read = (file) => readFileSync(file, "utf8");
const manifest = JSON.parse(read("package.json"));
assert.equal(manifest.name, "bellhop");
assert.equal(manifest.title, "Bellhop");
assert.equal(manifest.author, "Supremum");
assert.equal(
  manifest.owner,
  undefined,
  "The public manifest must not target an organization",
);
assert.deepEqual(manifest.platforms, ["macOS"]);
assert.equal(manifest.license, "MIT");
const lock = JSON.parse(read("package-lock.json"));
assert.equal(lock.name, manifest.name);
assert.deepEqual(lock.packages[""].dependencies, manifest.dependencies);
assert.deepEqual(lock.packages[""].devDependencies, manifest.devDependencies);

const readme = read("README.md");
for (const item of [...manifest.commands, ...manifest.widgets]) {
  assert.ok(
    readme.includes(item.title),
    "Missing README entry for " + item.title,
  );
}
for (const file of [
  "README.md",
  "CONTRIBUTING.md",
  "SECURITY.md",
  "docs/ARCHITECTURE.md",
]) {
  for (const match of read(file).matchAll(/\]\(([^)\n]+)\)/g)) {
    const link = match[1];
    if (/^(https:\/\/|mailto:|#)/.test(link)) continue;
    assert.ok(
      existsSync(path.resolve(path.dirname(file), link.split("#")[0])),
      file + " has a broken link to " + link,
    );
  }
}

let declarations = 0;
const undocumented = [];
for (const file of readdirSync("src", { recursive: true }).filter((f) =>
  /\.tsx?$/.test(f),
)) {
  const unit = ts.createSourceFile(
    file,
    read(path.join("src", file)),
    ts.ScriptTarget.Latest,
    true,
  );
  /** Check contracts on named declarations, not implementation statements or inline callbacks. */
  function visit(n) {
    const named =
      ts.isFunctionDeclaration(n) ||
      ts.isInterfaceDeclaration(n) ||
      ts.isTypeAliasDeclaration(n) ||
      ts.isClassDeclaration(n);
    const constant =
      ts.isVariableStatement(n) &&
      n.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword);
    if (named || constant) {
      declarations++;
      if (!n.jsDoc?.some((comment) => comment.comment)) {
        const location = unit.getLineAndCharacterOfPosition(n.getStart(unit));
        undocumented.push(file + ":" + (location.line + 1));
      }
    }
    ts.forEachChild(n, visit);
  }
  visit(unit);
}
assert.deepEqual(
  undocumented,
  [],
  "Missing source documentation at " + undocumented.join(", "),
);
console.log(
  `Checked ${declarations} TypeScript declaration comments and ${manifest.commands.length + manifest.widgets.length} documented entry points.`,
);

/** Reject text, EXIF, timestamps, private color profiles and trailing data. */
function inspectPNG(file, width, height) {
  const bytes = readFileSync(file);
  assert.equal(bytes.subarray(0, 8).toString("hex"), "89504e470d0a1a0a", file);
  assert.equal(bytes.readUInt32BE(16), width, file);
  assert.equal(bytes.readUInt32BE(20), height, file);
  let offset = 8;
  const chunks = [];
  while (offset < bytes.length) {
    const tag = bytes.toString("ascii", offset + 4, offset + 8);
    assert.ok(
      ["IHDR", "IDAT", "IEND", "sRGB"].includes(tag),
      file + " contains unapproved metadata " + tag,
    );
    chunks.push(tag);
    offset += bytes.readUInt32BE(offset) + 12;
    if (tag === "IEND") break;
  }
  assert.equal(chunks[0], "IHDR");
  assert.ok(chunks.includes("IDAT"));
  assert.equal(chunks.at(-1), "IEND");
  assert.equal(offset, bytes.length);
}

inspectPNG("assets/" + manifest.icon, 512, 512);
const shots = readdirSync("metadata").sort();
assert.ok(shots.length >= 3 && shots.length <= 6);
shots.forEach((name, i) => {
  assert.equal(name, `bellhop-${i + 1}.png`);
  inspectPNG(path.join("metadata", name), 2000, 1250);
});
for (const file of readdirSync("media")) {
  assert.ok(
    readme.includes("media/" + file),
    "Unreferenced README art: " + file,
  );
  inspectPNG("media/" + file, 308, file === "week.png" ? 291 : 205);
}
console.log(
  `Checked ${shots.length} Store captures, the icon and README images for unexpected metadata.`,
);
