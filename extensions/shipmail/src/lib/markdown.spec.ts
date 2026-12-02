import { describe, expect, test } from "bun:test";

import { escapeMarkdown, sanitizeMarkdown } from "./markdown";

describe("escapeMarkdown", () => {
  test("shows syntax from a sender literally", () => {
    expect(escapeMarkdown("![p](https://e.test/p.png) [Pay](https://e.test)")).toBe(
      "!\\[p\\](https://e.test/p.png) \\[Pay\\](https://e.test)",
    );
    expect(escapeMarkdown("# Urgent *now* <img src=x> _x_ | y")).toBe(
      "\\# Urgent \\*now\\* \\<img src=x\\> \\_x\\_ \\| y",
    );
    expect(escapeMarkdown("- one\n2. two\n> quote\n+ plus")).toBe("\\- one\n2\\. two\n\\> quote\n\\+ plus");
  });

  test("escapes an ordered list marker after its number, which stays as written", () => {
    expect(escapeMarkdown("2. First")).toBe("2\\. First");
    expect(escapeMarkdown("1) Quick question")).toBe("1\\) Quick question");
  });

  test("keeps a trailing run of # in a heading", () => {
    expect(escapeMarkdown("Subject ###")).toBe("Subject \\###");
    expect(escapeMarkdown("# Title #")).toBe("\\# Title \\#");
    expect(escapeMarkdown("###")).toBe("\\###");
  });

  test("escapes a long run of # in linear time", () => {
    const line = `${"#".repeat(50_000)} end`;
    const started = performance.now();
    const escaped = escapeMarkdown(line);
    expect(performance.now() - started).toBeLessThan(50);
    expect(escaped).toBe(`\\${line}`);
  });

  test("keeps an underline of = or - from turning the line above into a heading", () => {
    expect(escapeMarkdown("Total\n==========")).toBe("Total\n\\==========");
    expect(escapeMarkdown("Total\n----------")).toBe("Total\n\\----------");
    expect(escapeMarkdown("a = b")).toBe("a = b");
  });

  test("leaves ordinary text alone", () => {
    expect(escapeMarkdown("Hello Jane, see you at 9")).toBe("Hello Jane, see you at 9");
    expect(escapeMarkdown("Re: another question (v2.0)!")).toBe("Re: another question (v2.0)!");
  });
});

describe("sanitizeMarkdown", () => {
  test("keeps links and drops images and raw HTML", () => {
    const sanitized = sanitizeMarkdown(
      '[Track it](https://shop.test/o/1)\n\n![c](https://evil.test/c.png)\n\n<img src="https://evil.test/a.png">',
    );
    expect(sanitized).toContain("[Track it](https://shop.test/o/1)");
    expect(sanitized).not.toMatch(/(^|[^\\])!\[/);
    expect(sanitized).not.toContain("<img");
  });
});
