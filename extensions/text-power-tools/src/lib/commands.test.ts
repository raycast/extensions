import { describe, expect, it } from "vitest";
import { ALL_COMMANDS, COMMAND_MAP } from "./commands";
import { compressIpv6 } from "./transforms/generate";
import { DEFAULT_SETTINGS } from "./types";

function run(id: string, input: string, params: Record<string, string> = {}, clipboard = "") {
  const cmd = COMMAND_MAP.get(id);
  if (!cmd) {
    throw new Error(`Missing command: ${id}`);
  }
  return cmd.execute({
    input,
    clipboard,
    params,
    settings: DEFAULT_SETTINGS,
  });
}

describe("Merged command registry", () => {
  it("has unique IDs and at most 3 inline parameters per command", () => {
    const ids = ALL_COMMANDS.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const cmd of ALL_COMMANDS) {
      expect(cmd.parameters?.length ?? 0, `${cmd.id} exceeds 3 params`).toBeLessThanOrEqual(3);
    }
    expect(ALL_COMMANDS.length).toBe(59);
  });
});

describe("Filter & Extract", () => {
  const sample = "INFO start\nERROR disk full\nWARN retry\nERROR timeout";

  it("filters lines including/excluding string and regex", () => {
    expect(run("textPowerTools.filterLinesInclude", sample, { filter: "ERROR" }).output).toBe(
      "ERROR disk full\nERROR timeout",
    );
    expect(run("textPowerTools.filterLinesExclude", sample, { filter: "ERROR" }).output).toBe("INFO start\nWARN retry");
    expect(
      run("textPowerTools.filterLinesInclude", sample, { filter: "^(INFO|WARN)", sourceType: "regex" }).output,
    ).toBe("INFO start\nWARN retry");
    const cut = run("textPowerTools.filterLinesInclude", sample, {
      filter: "ERROR",
      sourceType: "regex",
      target: "cut",
    });
    expect(cut.output).toBe("INFO start\nWARN retry");
    expect(cut.clipboardText).toBe("ERROR disk full\nERROR timeout");
  });

  it("extracts info and counts occurrences", () => {
    expect(
      run("textPowerTools.extractInformation", "user id=42 ok\nother\nuser id=99 ok", {
        filter: "id=(\\d+)",
        replacement: "$1",
      }).output,
    ).toBe("42\n99");
    expect(run("textPowerTools.countOccurrences", "b\na\nb\na\nb", { mode: "all" }).output).toBe("3\tb\n2\ta");
    expect(run("textPowerTools.countOccurrences", "a\na\nb\na", { mode: "adjacent" }).output).toBe("2\ta\n1\tb\n1\ta");
  });
});

describe("Pad, Affix, Trim, Table, Join & Split", () => {
  it("pads, affixes, and trims lines", () => {
    expect(run("textPowerTools.padLines", "7\n42", { direction: "start", length: "4", padString: "0" }).output).toBe(
      "0007\n0042",
    );
    expect(run("textPowerTools.padLines", "a\nabc", { direction: "end", length: "5", padString: "." }).output).toBe(
      "a....\nabc..",
    );
    expect(run("textPowerTools.affixLines", "a\nb", { mode: "prefix", prefix: "- " }).output).toBe("- a\n- b");
    expect(run("textPowerTools.affixLines", "a\nb", { mode: "suffix", prefix: ";" }).output).toBe("a;\nb;");
    expect(run("textPowerTools.affixLines", "a\nb", { mode: "both", prefix: '"' }).output).toBe('"a"\n"b"');
    expect(run("textPowerTools.affixLines", "a\nb", { mode: "wrap", prefix: "[", suffix: "]" }).output).toBe(
      "[a]\n[b]",
    );
    expect(run("textPowerTools.trimLines", "  a  \n\tb ", { direction: "start" }).output).toBe("a  \nb ");
    expect(run("textPowerTools.trimLines", "  a  \n\tb ", { direction: "both" }).output).toBe("a\nb");
  });

  it("formats table, joins, and splits lines", () => {
    expect(
      run("textPowerTools.formatContentAsTable", "a|bb\nccc|d", { delimiter: "|", padding: "padded" }).output,
    ).toBe("a   | bb\nccc | d");
    expect(run("textPowerTools.joinLines", "a\nb\nc\nd", { lineCount: "2", joinString: "," }).output).toBe("a,b\nc,d");
    expect(run("textPowerTools.joinLines", "a\nb\nc\nd", { lineCount: "3", joinString: " " }).output).toBe("a b c\nd");
    expect(run("textPowerTools.joinLines", "a\nb\nc\nd", { lineCount: "", joinString: "," }).output).toBe("a,b,c,d");
    expect(run("textPowerTools.joinLines", "a\nb\nc\nd", { lineCount: "1", joinString: "-" }).output).toBe("a-b-c-d");
    expect(run("textPowerTools.joinLines", "a\nb\nc\nd", { lineCount: "0", joinString: " " }).output).toBe("a b c d");
    expect(run("textPowerTools.splitLines", "a,b\nc,d", { splitString: "," }).output).toBe("a\nb\nc\nd");
  });
});

describe("Change Case & Text Transformations", () => {
  it("converts cases and separates words", () => {
    expect(run("textPowerTools.changeCase", "hello world", { caseType: "camelCase" }).output).toBe("helloWorld");
    expect(run("textPowerTools.changeCase", "hello world", { caseType: "pascalCase" }).output).toBe("HelloWorld");
    expect(run("textPowerTools.changeCase", "helloWorld", { caseType: "snakeCase" }).output).toBe("hello_world");
    expect(run("textPowerTools.changeCase", "helloWorld", { caseType: "dashCase" }).output).toBe("hello-world");
    expect(run("textPowerTools.changeCase", "helloWorld", { caseType: "constantCase" }).output).toBe("HELLO_WORLD");
    expect(run("textPowerTools.changeCase", "helloWorld", { caseType: "dotCase" }).output).toBe("hello.world");
    expect(run("textPowerTools.changeCase", "AbC", { caseType: "swapCase" }).output).toBe("aBc");
    expect(run("textPowerTools.separateWords", "helloWorld", { separator: "space" }).output).toBe("hello World");
    expect(run("textPowerTools.separateWords", "helloWorld", { separator: "forwardSlash" }).output).toBe("hello/World");
    expect(run("textPowerTools.separateWords", "helloWorld", { separator: "backslash" }).output).toBe("hello\\World");
    expect(run("textPowerTools.reverseText", "abc").output).toBe("cba");
    expect(run("textPowerTools.latinize", "café naïve").output).toBe("cafe naive");
    expect(run("textPowerTools.slugify", "Hello World!").output).toBe("hello-world");
  });
});

describe("Sorting", () => {
  it("sorts semver, decimal, hex, ip, column, reverse", () => {
    expect(
      run("textPowerTools.sortLines", "1.10.0\n1.2.0\n2.0.0", { method: "semver", direction: "ascending" }).output,
    ).toBe("1.2.0\n1.10.0\n2.0.0");
    expect(run("textPowerTools.sortLines", "10\n2\n30", { method: "decimal", direction: "ascending" }).output).toBe(
      "2\n10\n30",
    );
    expect(run("textPowerTools.sortLines", "a\nff\n2", { method: "hexadecimal", direction: "descending" }).output).toBe(
      "ff\na\n2",
    );
    expect(
      run("textPowerTools.sortLines", "10.0.0.2\n10.0.0.10\n10.0.0.1", { method: "ipAddress", direction: "ascending" })
        .output,
    ).toBe("10.0.0.1\n10.0.0.2\n10.0.0.10");
    expect(
      run("textPowerTools.sortLinesAtColumn", "1-c\n2-a\n3-b", {
        column: "3",
        sensitivity: "sensitive",
        direction: "ascending",
      }).output,
    ).toBe("2-a\n3-b\n1-c");
    expect(run("textPowerTools.reverseLines", "a\nb\nc").output).toBe("c\nb\na");
  });
});

describe("Encoders & Number Converters", () => {
  it("roundtrips encodings and escapes JSON to a single line", () => {
    expect(
      run(
        "textPowerTools.urlEncodeDecode",
        run("textPowerTools.urlEncodeDecode", "a b&c", { direction: "encode" }).output,
        { direction: "decode" },
      ).output,
    ).toBe("a b&c");
    expect(
      run("textPowerTools.base64", run("textPowerTools.base64", "hello", { direction: "encode" }).output, {
        direction: "decode",
      }).output,
    ).toBe("hello");
    expect(
      run(
        "textPowerTools.htmlEntities",
        run("textPowerTools.htmlEntities", "<b>&</b>", { direction: "encode" }).output,
        { direction: "decode" },
      ).output,
    ).toBe("<b>&</b>");
    expect(
      run(
        "textPowerTools.xmlEntities",
        run("textPowerTools.xmlEntities", "<x attr='1'/>", { direction: "encode" }).output,
        { direction: "decode" },
      ).output,
    ).toBe("<x attr='1'/>");
    expect(run("textPowerTools.jsonEscape", 'a"b\nc', { direction: "encode" }).output).toBe('a\\"b\\nc');
    expect(run("textPowerTools.jsonEscape", 'a\\"b\\nc', { direction: "decode" }).output).toBe('a"b\nc');
    expect(
      run("textPowerTools.unicodeEscapes", run("textPowerTools.unicodeEscapes", "hi", { direction: "encode" }).output, {
        direction: "decode",
      }).output,
    ).toBe("hi");
  });

  it("converts and increments decimal/hex numbers including 8-bit arithmetic", () => {
    expect(run("textPowerTools.convertHexToDecimal", "ff\n10", { arithmetic: "arbitrary" }).output).toBe("255\n16");
    expect(run("textPowerTools.convertHexToDecimal", "ff\n7f", { arithmetic: "8" }).output).toBe("-1\n127");
    expect(run("textPowerTools.convertDecimalToHex", "-1\n127", { arithmetic: "8" }).output).toBe("ff\n7f");
    expect(run("textPowerTools.changeDecimalNumbers", "10\n-1", { increment: "1" }).output).toBe("11\n0");
    expect(run("textPowerTools.changeHexNumbers", "a\n10", { increment: "-1" }).output).toBe("9\nf");
    expect(run("textPowerTools.changeDecimalNumbers", "10\n20", { increment: "5" }).output).toBe("15\n25");
    expect(
      run("textPowerTools.commaizeNumbers", "1000\n-1234567.89\nTotal: 9876543", { mode: "add", separator: "," })
        .output,
    ).toBe("1,000\n-1,234,567.89\nTotal: 9,876,543");
    expect(run("textPowerTools.commaizeNumbers", "1000000", { mode: "add", separator: "_" }).output).toBe("1_000_000");
    expect(run("textPowerTools.commaizeNumbers", "1,234,567.89", { mode: "remove" }).output).toBe("1234567.89");
  });
});

describe("Remove & Clean", () => {
  it("cleans whitespace, newlines, duplicates, blanks, control, ANSI", () => {
    expect(run("textPowerTools.cleanWhitespace", "a b\tc", { mode: "removeWhitespace" }).output).toBe("abc");
    expect(run("textPowerTools.cleanWhitespace", "a\nb\nc", { mode: "removeNewLines" }).output).toBe("abc");
    expect(run("textPowerTools.cleanWhitespace", " a \n b ", { mode: "trimAndRemoveNewLines" }).output).toBe("ab");
    expect(run("textPowerTools.cleanWhitespace", "a   b\t\tc", { mode: "collapseSpaces" }).output).toBe("a b c");
    expect(run("textPowerTools.removeDuplicates", "a\nb\na\nc", { mode: "all" }).output).toBe("a\nb\nc");
    expect(run("textPowerTools.removeDuplicates", "a\na\nb\na", { mode: "adjacent" }).output).toBe("a\nb\na");
    expect(run("textPowerTools.keepDuplicateOrUniqueLines", "a\nb\na\nc\nb", { what: "duplicates" }).output).toBe(
      "a\nb",
    );
    expect(run("textPowerTools.keepDuplicateOrUniqueLines", "a\nb\na\nc", { what: "uniques" }).output).toBe("b\nc");
    expect(run("textPowerTools.removeEmptyOrBlankLines", "a\n\nb\n\nc", { type: "empty", mode: "all" }).output).toBe(
      "a\nb\nc",
    );
    expect(run("textPowerTools.removeEmptyOrBlankLines", "a\n\n\nb", { type: "empty", mode: "surplus" }).output).toBe(
      "a\n\nb",
    );
    expect(run("textPowerTools.stripSpecialCharacters", "\u001b[31mred\u001b[0m", { type: "ansi" }).output).toBe("red");
    expect(run("textPowerTools.stripSpecialCharacters", "a\u0000b\u0007c", { type: "control" }).output).toBe("abc");
  });
});

describe("Generators & Sequences", () => {
  it("generates GUIDs, IPs, coordinates, strings, sequences, line numbers, spread paste", () => {
    expect(run("textPowerTools.generateGuids", "", { format: "withDash", count: "2" }).output.split("\n")).toHaveLength(
      2,
    );
    expect(run("textPowerTools.generateGuids", "", { format: "noDash", count: "1" }).output).not.toContain("-");
    expect(run("textPowerTools.generateRandomIps", "", { type: "ipv4", count: "3" }).output.split("\n")).toHaveLength(
      3,
    );
    expect(
      run("textPowerTools.generateRandomCoordinates", "", { region: "Europe", count: "2" }).output.split("\n"),
    ).toHaveLength(2);
    expect(
      run("textPowerTools.generateRandomString", "", { charset: "lowercase", length: "6-10", count: "3" }).output.split(
        "\n",
      ),
    ).toHaveLength(3);
    expect(run("textPowerTools.insertDecimalSequence", "", { start: "10", increment: "5", count: "3" }).output).toBe(
      "10\n15\n20",
    );
    expect(run("textPowerTools.insertRomanSequence", "", { start: "1", increment: "1", count: "4" }).output).toBe(
      "I\nII\nIII\nIV",
    );
    expect(
      run("textPowerTools.insertSequence", "", { sequence: "lowercaseGreek", count: "24" }).output.endsWith("ω"),
    ).toBe(true);
    expect(
      run("textPowerTools.insertLineNumbers", "a\nb\nc\nd\ne\nf\ng\nh\ni\nj", { style: "padded" }).output.startsWith(
        "01 a",
      ),
    ).toBe(true);
    expect(run("textPowerTools.spreadPaste", "x\ny\nz", { mode: "once", emptyLines: "include" }, "1\n2").output).toBe(
      "1\n2\nz",
    );
    expect(run("textPowerTools.spreadPaste", "x\ny\nz", { mode: "repeat", emptyLines: "include" }, "1\n2").output).toBe(
      "1\n2\n1",
    );
  });
});

describe("Regression fixes", () => {
  it("preserves regex metacharacters like \\D in case-insensitive extractInformation", () => {
    const cmd = COMMAND_MAP.get("textPowerTools.extractInformation")!;
    const res = cmd.execute({
      input: "code=ABC123\ncode=456",
      clipboard: "",
      params: { filter: "code=(\\D+)", replacement: "$1" },
      settings: { ...DEFAULT_SETTINGS, caseSensitiveFiltering: false },
    });
    expect(res.output).toBe("ABC");
  });

  it("roundtrips multiline HTML and XML entities with \\n (not \\r)", () => {
    const input = "line 1\n<b>line 2</b>";
    const htmlEnc = run("textPowerTools.htmlEntities", input, { direction: "encode" }).output;
    expect(htmlEnc).toContain("&#10;");
    expect(htmlEnc).not.toContain("&#13;");
    expect(run("textPowerTools.htmlEntities", htmlEnc, { direction: "decode" }).output).toBe(input);

    const xmlEnc = run("textPowerTools.xmlEntities", input, { direction: "encode" }).output;
    expect(xmlEnc).toContain("&#10;");
    expect(run("textPowerTools.xmlEntities", xmlEnc, { direction: "decode" }).output).toBe(input);
  });

  it("compresses IPv6 zero runs on octet boundaries without corrupting preceding hextets", () => {
    expect(compressIpv6(["10", "0", "0", "2", "1", "2", "3", "4"])).toBe("10::2:1:2:3:4");
    expect(compressIpv6(["0", "0", "1", "2", "3", "4", "5", "6"])).toBe("::1:2:3:4:5:6");
    expect(compressIpv6(["1", "2", "3", "4", "5", "6", "0", "0"])).toBe("1:2:3:4:5:6::");
  });

  it("handles huge 8-bit hex increments in O(1) and removes space thousands separators", () => {
    expect(run("textPowerTools.changeHexNumbers", "00", { increment: "1000000000", arithmetic: "8" }).output).toBe("0");
    expect(run("textPowerTools.commaizeNumbers", "1 234 567", { mode: "remove" }).output).toBe("1234567");
  });

  it("preserves table alignment, trims trailing spaces for lastWord, handles invalid semver, and reverses graphemes", () => {
    expect(run("textPowerTools.formatContentAsTable", "|a\nbb|c", { delimiter: "|", padding: "padded" }).output).toBe(
      "   | a\nbb | c",
    );
    expect(
      run("textPowerTools.sortLines", "alpha zzz  \nbeta aaa ", { method: "lastWord", direction: "ascending" }).output,
    ).toBe("beta aaa \nalpha zzz  ");
    expect(() =>
      run("textPowerTools.sortLines", "not-a-semver\n1.0.0", { method: "semver", direction: "ascending" }),
    ).toThrow(/invalid semantic version/i);
    expect(run("textPowerTools.reverseText", "a👍🏽b").output).toBe("b👍🏽a");
    expect(
      run("textPowerTools.generateRandomCoordinates", "", { region: "Africa", count: "2" }).output.split("\n"),
    ).toHaveLength(2);
    expect(
      run("textPowerTools.generateRandomCoordinates", "", { region: "SouthAmerica", count: "2" }).output.split("\n"),
    ).toHaveLength(2);
  });
});
