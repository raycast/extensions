const { describe, it } = require("node:test");
const assert = require("node:assert/strict");

const { formatUnifiedDiff } = require("../src/lib/diff.ts");
const { runDefinition } = require("../src/lib/execute.ts");
const {
  ADVANCED_COMMANDS,
  applyTemplateCommand,
  compareTextListsCommand,
  multiFindReplaceCommand,
} = require("../src/lib/registry/advanced.ts");
const { DEFAULT_SETTINGS } = require("../src/lib/types.ts");

function runCmd(cmd, input, params = {}, clipboard = "") {
  return runDefinition(cmd, { input, clipboard, params, settings: DEFAULT_SETTINGS });
}

describe("ADVANCED_COMMANDS registry", () => {
  it("exports compareTextListsCommand, multiFindReplaceCommand, and applyTemplateCommand", () => {
    assert.equal(ADVANCED_COMMANDS.length, 3);
    assert.deepEqual(
      ADVANCED_COMMANDS.map((c) => c.id),
      [
        "textPowerTools.compareTextLists",
        "textPowerTools.multiFindReplace",
        "textPowerTools.applyTemplate",
      ],
    );
  });
});

describe("compareTextListsCommand", () => {
  it("matches exact command metadata and parameter specs", () => {
    assert.equal(compareTextListsCommand.id, "textPowerTools.compareTextLists");
    assert.equal(compareTextListsCommand.cliName, "cmd-compare-text-lists");
    assert.equal(compareTextListsCommand.title, "Compare Texts & Lists");
    assert.equal(compareTextListsCommand.category, "Filter");
    assert.equal(compareTextListsCommand.customView, "optionList");
    assert.equal(compareTextListsCommand.lineBased, false);

    const byName = new Map(compareTextListsCommand.parameters.map((p) => [p.name, p]));
    assert.deepEqual(
      byName.get("mode").options.map((o) => o.value),
      ["unifiedDiff", "intersection", "diffFirstOnly", "diffSecondOnly", "symmetricDiff", "union"],
    );
    for (const name of ["secondInput", "swapSides", "ignoreWhitespace", "ignoreCase", "dedupe"]) {
      assert.equal(byName.get(name).inline, false, `${name} should have inline: false`);
    }
    assert.equal(byName.get("dedupe").defaultValue, "yes");
  });

  it("computes intersection, differences, symmetricDiff, and union with dedupe=yes default", () => {
    const a = "A\nB\nB\nC";
    const b = "B\nD";

    assert.equal(runCmd(compareTextListsCommand, a, { mode: "intersection", secondInput: b }).output, "B");
    assert.equal(runCmd(compareTextListsCommand, a, { mode: "diffFirstOnly", secondInput: b }).output, "A\nC");
    assert.equal(runCmd(compareTextListsCommand, a, { mode: "diffSecondOnly", secondInput: b }).output, "D");
    assert.equal(runCmd(compareTextListsCommand, a, { mode: "symmetricDiff", secondInput: b }).output, "A\nC\nD");
    assert.equal(runCmd(compareTextListsCommand, a, { mode: "union", secondInput: b }).output, "A\nB\nC\nD");
  });

  it("falls back to ctx.clipboard when secondInput is empty", () => {
    const res = runCmd(compareTextListsCommand, "A\nB\nC", { mode: "intersection", secondInput: "" }, "B\nD");
    assert.equal(res.output, "B");
  });

  it("supports swapSides, dedupe=no, ignoreWhitespace, and ignoreCase", () => {
    assert.equal(
      runCmd(compareTextListsCommand, "A\nB\nB\nC", { mode: "intersection", secondInput: "B\nD", dedupe: "no" }).output,
      "B\nB",
    );
    assert.equal(
      runCmd(compareTextListsCommand, "A\nB\nB\nC", { mode: "union", secondInput: "B\nD", dedupe: "no" }).output,
      "A\nB\nB\nC\nB\nD",
    );
    assert.equal(
      runCmd(compareTextListsCommand, "A\nB\nC", { mode: "diffFirstOnly", secondInput: "B\nD", swapSides: "yes" })
        .output,
      "D",
    );
    assert.equal(
      runCmd(compareTextListsCommand, "  Hello   World \nFoo", {
        mode: "intersection",
        secondInput: "hello world\nbar",
        ignoreWhitespace: "yes",
        ignoreCase: "yes",
      }).output,
      "  Hello   World ",
    );
  });

  it("handles unifiedDiff for identical, normalized-identical, and differing texts", () => {
    const same = runCmd(compareTextListsCommand, "alpha\nbeta", { mode: "unifiedDiff", secondInput: "alpha\nbeta" });
    assert.match(same.output, /no changes/i);
    assert.match(same.message, /no changes/i);

    const sameNormalized = runCmd(compareTextListsCommand, "  Alpha \nBeta", {
      mode: "unifiedDiff",
      secondInput: "alpha\nbeta",
      ignoreWhitespace: "yes",
      ignoreCase: "yes",
    });
    assert.match(sameNormalized.output, /no changes/i);

    const diff = runCmd(compareTextListsCommand, "a\nb\nc", { mode: "unifiedDiff", secondInput: "a\nB\nc" });
    assert.match(diff.output, /^-b$/m);
    assert.match(diff.output, /^\+B$/m);
    assert.match(diff.message, /\+1 \/ -1/);
  });

  it("computes exact diff for 10,000-line docs with localized edits and no approximate warning", () => {
    const linesA = Array.from({ length: 10_000 }, (_, i) => `line-${i + 1}`);
    const linesB = [...linesA];
    linesB[40] = "line-41-edited";
    linesB[60] = "line-61-edited";

    const diffRes = formatUnifiedDiff(linesA.join("\n"), linesB.join("\n"));
    assert.equal(diffRes.approximate, false);
    assert.equal(diffRes.changed, true);
    assert.equal(diffRes.removed, 2);
    assert.equal(diffRes.added, 2);
    assert.match(diffRes.diff, /^@@ -38,7 \+38,7 @@$/m);
    assert.match(diffRes.diff, /^-line-41$/m);
    assert.match(diffRes.diff, /^\+line-41-edited$/m);
    assert.match(diffRes.diff, /^@@ -58,7 \+58,7 @@$/m);
    assert.match(diffRes.diff, /^-line-61$/m);
    assert.match(diffRes.diff, /^\+line-61-edited$/m);

    const cmdRes = runCmd(compareTextListsCommand, linesA.join("\n"), {
      mode: "unifiedDiff",
      secondInput: linesB.join("\n"),
    });
    assert.equal(cmdRes.approximateDiff, false);
    assert.equal(cmdRes.warning, undefined);
    assert.equal(cmdRes.message, "+2 / -2 line(s)");
    assert.equal(cmdRes.output, diffRes.diff);
  });

  it("marks huge completely different diffs as approximate without polluting copyable output", () => {
    const linesA = Array.from({ length: 1500 }, (_, i) => `old-${i}`);
    const linesB = Array.from({ length: 1500 }, (_, i) => `new-${i}`);

    const diffRes = formatUnifiedDiff(linesA.join("\n"), linesB.join("\n"));
    assert.equal(diffRes.approximate, true);
    assert.equal(diffRes.removed, 1500);
    assert.equal(diffRes.added, 1500);
    assert.doesNotMatch(diffRes.diff, /approximate/i);

    const cmdRes = runCmd(compareTextListsCommand, linesA.join("\n"), {
      mode: "unifiedDiff",
      secondInput: linesB.join("\n"),
    });
    assert.equal(cmdRes.approximateDiff, true);
    assert.ok(cmdRes.warning, "expected approximate diff warning");
    assert.match(cmdRes.warning, /approximate/i);
    assert.doesNotMatch(cmdRes.output, /approximate/i);

    const setRes = runCmd(compareTextListsCommand, linesA.join("\n"), {
      mode: "intersection",
      secondInput: linesB.join("\n"),
    });
    assert.ok(setRes.warning, "expected set-comparison large-input warning");
    assert.match(setRes.warning, /linear-time set comparison/i);
    assert.equal(setRes.approximateDiff, undefined);
  });

  it("handles identical, pure insert, pure delete, and both sides of the 2,000,000-cell LCS boundary", () => {
    const identical = formatUnifiedDiff("same-1\nsame-2", "same-1\nsame-2");
    assert.deepEqual(identical, { diff: "", added: 0, removed: 0, changed: false, approximate: false });

    const pureInsert = formatUnifiedDiff("head\ntail", "head\nins-1\nins-2\ntail");
    assert.equal(pureInsert.approximate, false);
    assert.equal(pureInsert.added, 2);
    assert.equal(pureInsert.removed, 0);

    const pureDelete = formatUnifiedDiff("head\ndel-1\ndel-2\ntail", "head\ntail");
    assert.equal(pureDelete.approximate, false);
    assert.equal(pureDelete.added, 0);
    assert.equal(pureDelete.removed, 2);

    const largePureInsertA = Array.from({ length: 2000 }, (_, i) => `a-${i}`);
    const largePureInsertB = [
      ...largePureInsertA.slice(0, 1000),
      ...Array.from({ length: 1500 }, (_, i) => `ins-${i}`),
      ...largePureInsertA.slice(1000),
    ];
    const largePureInsert = formatUnifiedDiff(largePureInsertA.join("\n"), largePureInsertB.join("\n"));
    assert.equal(largePureInsert.approximate, false);
    assert.equal(largePureInsert.removed, 0);
    assert.equal(largePureInsert.added, 1500);

    const atBoundaryA = Array.from({ length: 1000 }, (_, i) => (i === 500 ? "SHARED" : `a-${i}`));
    const atBoundaryB = Array.from({ length: 2000 }, (_, i) => (i === 1000 ? "SHARED" : `b-${i}`));
    const atBoundary = formatUnifiedDiff(atBoundaryA.join("\n"), atBoundaryB.join("\n"));
    assert.equal(atBoundary.approximate, false);
    assert.equal(atBoundary.removed, 999);
    assert.equal(atBoundary.added, 1999);

    const overBoundaryB = Array.from({ length: 2001 }, (_, i) => (i === 1000 ? "SHARED" : `b-${i}`));
    const overBoundary = formatUnifiedDiff(atBoundaryA.join("\n"), overBoundaryB.join("\n"));
    assert.equal(overBoundary.approximate, true);
    assert.equal(overBoundary.removed, 1000);
    assert.equal(overBoundary.added, 2001);
  });
});

describe("multiFindReplaceCommand", () => {
  it("matches exact command metadata and parameter specs", () => {
    assert.equal(multiFindReplaceCommand.id, "textPowerTools.multiFindReplace");
    assert.equal(multiFindReplaceCommand.cliName, "cmd-multi-find-replace");
    assert.equal(multiFindReplaceCommand.title, "Multi-Step Find & Replace");
    assert.equal(multiFindReplaceCommand.category, "Sanitize");
    assert.equal(multiFindReplaceCommand.lineBased, false);

    const byName = new Map(multiFindReplaceCommand.parameters.map((p) => [p.name, p]));
    assert.equal(byName.get("rules").required, true);
    assert.equal(byName.get("ruleSeparator").inline, false);
    assert.equal(byName.get("ruleSeparator").defaultValue, "=>");
    assert.deepEqual(
      byName.get("mode").options.map((o) => o.value),
      ["literal", "literalInsensitive", "regex", "regexInsensitive"],
    );
  });

  it("executes rules sequentially and ignores blank lines", () => {
    const res = runCmd(multiFindReplaceCommand, "a x a", {
      rules: "a => b\n\n  \nb => c\n",
      mode: "literal",
    });
    assert.equal(res.output, "c x c");
    assert.match(res.message, /2 rules/);
  });

  it("supports custom separator, deletions, literalInsensitive, regex, and regexInsensitive", () => {
    assert.equal(
      runCmd(multiFindReplaceCommand, "foo bar", {
        rules: "foo -> baz\nbar -> ",
        ruleSeparator: "->",
        mode: "literal",
      }).output,
      "baz ",
    );
    assert.equal(
      runCmd(multiFindReplaceCommand, "Hello hello", {
        rules: "hello => hi",
        mode: "literalInsensitive",
      }).output,
      "hi hi",
    );
    assert.equal(
      runCmd(multiFindReplaceCommand, "id-123 id-456", {
        rules: "id-(\\d+) => #$1\n#(\\d+) => [$1]",
        mode: "regex",
      }).output,
      "[123] [456]",
    );
    assert.equal(
      runCmd(multiFindReplaceCommand, "ABC abc", {
        rules: "abc => z",
        mode: "regexInsensitive",
      }).output,
      "z z",
    );
  });

  it("throws errors naming 1-based rule number on missing separator or invalid regex", () => {
    assert.throws(
      () => runCmd(multiFindReplaceCommand, "hello", { rules: "a => b\nbad rule without sep", mode: "literal" }),
      /Rule 2:.*missing separator/,
    );
    assert.throws(
      () => runCmd(multiFindReplaceCommand, "hello", { rules: "a => b\n\n[unclosed => x", mode: "regex" }),
      /Rule 2:.*invalid regex/,
    );
    assert.throws(
      () => runCmd(multiFindReplaceCommand, "hello", { rules: "=> x", mode: "literal" }),
      /Rule 1:.*empty/,
    );
    assert.throws(
      () => runCmd(multiFindReplaceCommand, "hello", { rules: "   \n  ", mode: "literal" }),
      /At least one/,
    );
  });
});

describe("applyTemplateCommand", () => {
  it("matches exact command metadata", () => {
    assert.equal(applyTemplateCommand.id, "textPowerTools.applyTemplate");
    assert.equal(applyTemplateCommand.cliName, "cmd-apply-template");
    assert.equal(applyTemplateCommand.title, "Apply Variable Template");
    assert.equal(applyTemplateCommand.category, "Format");
    assert.equal(applyTemplateCommand.lineBased, true);
    assert.equal(applyTemplateCommand.parameters[0].name, "template");
    assert.equal(applyTemplateCommand.parameters[0].required, true);
  });

  it("substitutes all supported template variables", () => {
    const res = runCmd(applyTemplateCommand, "  Alpha  \nbeta", {
      template: "{{n}}/{{count}} (idx={{index}}, idx0={{index0}}): raw=[{{line}}] trim=[{{trimmed}}] up=[{{upper}}] lo=[{{lower}}]",
    });
    assert.equal(
      res.output,
      [
        "1/2 (idx=1, idx0=0): raw=[  Alpha  ] trim=[Alpha] up=[  ALPHA  ] lo=[  alpha  ]",
        "2/2 (idx=2, idx0=1): raw=[beta] trim=[beta] up=[BETA] lo=[beta]",
      ].join("\n"),
    );
  });

  it("preserves CRLF and trailing newline via lineBased normalization", () => {
    const res = runCmd(applyTemplateCommand, "one\r\ntwo\r\n", { template: "{{n}}. {{line}}" });
    assert.equal(res.output, "1. one\r\n2. two\r\n");
  });

  it("throws clear error with variable name and 1-based character position for unknown variable", () => {
    assert.throws(
      () => runCmd(applyTemplateCommand, "a", { template: "{{foo}}" }),
      (err) => {
        assert.match(err.message, /foo/);
        assert.match(err.message, /position 1/);
        return true;
      },
    );
    assert.throws(
      () => runCmd(applyTemplateCommand, "a", { template: "prefix {{foo}} suffix" }),
      (err) => {
        assert.match(err.message, /foo/);
        assert.match(err.message, /position 8/);
        return true;
      },
    );
    assert.throws(
      () => runCmd(applyTemplateCommand, "a", { template: "x {{}}" }),
      /position 3/,
    );
  });

  it("performs single-pass replacement without re-evaluating substituted content", () => {
    const payload = "{{n}} {{foo}} ${process.exit(1)}";
    const res = runCmd(applyTemplateCommand, payload, { template: "[{{index}}] {{line}}" });
    assert.equal(res.output, `[1] ${payload}`);
  });
});
