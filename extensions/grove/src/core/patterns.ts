/**
 * File patterns such as "*.sln; *.slnx": separated by ';' or ',', matched against a whole
 * file name (not a path), ignoring case. `*` matches any run of characters, `?` exactly one,
 * and `\` escapes the next character.
 */
export class PatternList {
  readonly patterns: readonly string[];
  private readonly regexes: readonly RegExp[];

  private constructor(patterns: string[]) {
    this.patterns = patterns;
    this.regexes = patterns.map(toRegExp);
  }

  static parse(text: string | null | undefined): PatternList {
    if (!text || !text.trim()) {
      return new PatternList([]);
    }
    const parts = text
      .split(/[;,]/)
      .map((p) => p.trim())
      .filter((p) => p.length > 0);
    return new PatternList(parts);
  }

  get isEmpty(): boolean {
    return this.patterns.length === 0;
  }

  /** True if `fileName` (a name, not a path) matches any pattern. */
  matches(fileName: string): boolean {
    return this.regexes.some((r) => r.test(fileName));
  }
}

function toRegExp(pattern: string): RegExp {
  let source = "";
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i];
    if (c === "*") {
      source += "[\\s\\S]*";
    } else if (c === "?") {
      source += "[\\s\\S]";
    } else if (c === "\\" && i + 1 < pattern.length) {
      i++;
      source += escapeRegExp(pattern[i]);
    } else {
      source += escapeRegExp(c);
    }
  }
  return new RegExp(`^${source}$`, "i");
}

function escapeRegExp(c: string): string {
  return c.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
}
