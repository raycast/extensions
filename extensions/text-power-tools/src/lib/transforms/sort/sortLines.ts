import { compareCIDR } from "ip6addr";
import semverSort from "semver-sort";
import { countGraphemes, normalizeLocale } from "../../text";
import { joinLines, splitLinesPreserveEmpty } from "../../types";
import { compareNumbers, countWords, shuffleArray, sliceFromGrapheme } from "./basic";

export type SortMethod =
  | "caseSensitive"
  | "alphabeticalInsensitive"
  | "natural"
  | "caseSensitiveAtColumn"
  | "caseInsensitiveAtColumn"
  | "lengthCaseSensitive"
  | "lengthCaseInsensitive"
  | "wordCount"
  | "graphemeCount"
  | "lastWord"
  | "semver"
  | "ipAddress"
  | "decimal"
  | "hexadecimal"
  | "shuffle"
  | "reverse";

const DECIMAL_SORT_REGEX = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i;
const HEX_SORT_REGEX = /^(-)?(?:0x)?([0-9a-f]+)$/i;

function decimalKey(line: string): number | null {
  const text = line.trim();
  return DECIMAL_SORT_REGEX.test(text) ? Number(text) : null;
}

function hexKey(line: string): bigint | null {
  const match = HEX_SORT_REGEX.exec(line.trim());
  if (!match) {
    return null;
  }
  const value = BigInt(`0x${match[2]}`);
  return match[1] ? -value : value;
}

function withPrefix(address: string): string {
  if (address.includes("/")) {
    return address;
  }
  return `${address}/${address.includes(":") ? 128 : 32}`;
}

function sortIpAddressesOrCidrRanges(a: string, b: string): number {
  return compareCIDR(withPrefix(a.trim()), withPrefix(b.trim()));
}

function sortByKey<T>(
  lines: string[],
  keyOf: (line: string) => T,
  compareKeys: (a: T, b: T) => number,
  tieBreak: (a: string, b: string) => number,
  dir: number,
): string[] {
  const decorated = lines.map((line) => ({ line, key: keyOf(line) }));
  decorated.sort((a, b) => (compareKeys(a.key, b.key) || tieBreak(a.line, b.line)) * dir);
  return decorated.map((item) => item.line);
}

export function withFixedHeaderLines(
  input: string,
  headerLines: number,
  transformBody: (body: string) => string,
): string {
  if (!Number.isInteger(headerLines) || headerLines < 0) {
    throw new Error("Header lines must be a non-negative integer.");
  }
  if (headerLines === 0) {
    return transformBody(input);
  }
  const lines = splitLinesPreserveEmpty(input);
  if (headerLines >= lines.length) {
    return input;
  }
  const header = lines.slice(0, headerLines);
  const body = joinLines(lines.slice(headerLines));
  return joinLines([...header, transformBody(body)]);
}

export function sortLines(
  input: string,
  method: SortMethod,
  direction: "ascending" | "descending",
  column1Based = 1,
  locale?: string,
): string {
  if (
    (method === "caseSensitiveAtColumn" || method === "caseInsensitiveAtColumn") &&
    (!Number.isInteger(column1Based) || column1Based < 1)
  ) {
    throw new Error("Column must be a positive integer.");
  }
  const dir = direction === "descending" ? -1 : 1;
  const colIndex = Math.max(0, column1Based - 1);
  let lines = [...splitLinesPreserveEmpty(input)];

  const safeLocale = normalizeLocale(locale);
  let variantCollator: Intl.Collator | undefined;
  let baseCollator: Intl.Collator | undefined;
  const getVariantCollator = () =>
    (variantCollator ??= new Intl.Collator(safeLocale, { sensitivity: "variant", caseFirst: "upper" }));
  const getBaseCollator = () => (baseCollator ??= new Intl.Collator(safeLocale, { sensitivity: "accent" }));

  switch (method) {
    case "caseSensitive":
      lines.sort((a, b) => getVariantCollator().compare(a, b) * dir);
      break;
    case "alphabeticalInsensitive":
      lines.sort((a, b) => a.localeCompare(b, safeLocale, { sensitivity: "base" }) * dir);
      break;
    case "natural": {
      const naturalCollator = new Intl.Collator(safeLocale, { numeric: true, sensitivity: "base" });
      lines.sort((a, b) => naturalCollator.compare(a, b) * dir);
      break;
    }
    case "caseSensitiveAtColumn": {
      const mapped = lines.map((line) => ({ line, col: sliceFromGrapheme(line, colIndex) }));
      mapped.sort((a, b) => {
        const cmp =
          a.col === "" && b.col === ""
            ? getVariantCollator().compare(a.line, b.line)
            : getVariantCollator().compare(a.col, b.col);
        return cmp * dir;
      });
      lines = mapped.map((item) => item.line);
      break;
    }
    case "caseInsensitiveAtColumn": {
      const mapped = lines.map((line) => ({ line, col: sliceFromGrapheme(line, colIndex) }));
      mapped.sort((a, b) => {
        const cmp =
          a.col === "" && b.col === ""
            ? getBaseCollator().compare(a.line, b.line)
            : getBaseCollator().compare(a.col, b.col);
        return cmp * dir;
      });
      lines = mapped.map((item) => item.line);
      break;
    }
    case "lengthCaseSensitive":
      lines.sort((a, b) => {
        let cmp = compareNumbers(a.length, b.length);
        if (cmp === 0) {
          cmp = getVariantCollator().compare(a, b);
        }
        return cmp * dir;
      });
      break;
    case "lengthCaseInsensitive":
      lines.sort((a, b) => {
        let cmp = compareNumbers(a.length, b.length);
        if (cmp === 0) {
          cmp = getBaseCollator().compare(a, b);
        }
        return cmp * dir;
      });
      break;
    case "wordCount":
      lines = sortByKey(lines, countWords, compareNumbers, (a, b) => getBaseCollator().compare(a, b), dir);
      break;
    case "graphemeCount":
      lines = sortByKey(lines, countGraphemes, compareNumbers, (a, b) => getBaseCollator().compare(a, b), dir);
      break;
    case "lastWord": {
      const mapped = lines.map((line) => {
        const trimmed = line.trimEnd();
        const words = trimmed ? trimmed.split(/\s+/) : [];
        return { original: line, lastWord: words.length > 0 ? words[words.length - 1] : "" };
      });
      mapped.sort((a, b) => getVariantCollator().compare(a.lastWord, b.lastWord) * dir);
      lines = mapped.map((item) => item.original);
      break;
    }
    case "semver": {
      const nonEmpty = lines.filter((l) => l.trim() !== "");
      const emptyLines = lines.filter((l) => l.trim() === "");
      if (nonEmpty.length > 0) {
        try {
          if (nonEmpty.length === 1) {
            semverSort.asc([nonEmpty[0], nonEmpty[0]]);
            lines = [...nonEmpty, ...emptyLines];
          } else {
            const sortedNonEmpty = direction === "ascending" ? semverSort.asc(nonEmpty) : semverSort.desc(nonEmpty);
            lines = [...sortedNonEmpty, ...emptyLines];
          }
        } catch {
          throw new Error("Failed to sort: input contains invalid semantic version strings.");
        }
      }
      break;
    }
    case "ipAddress": {
      const nonEmpty = lines.filter((l) => l.trim() !== "");
      const emptyLines = lines.filter((l) => l.trim() === "");
      if (nonEmpty.length > 0) {
        try {
          if (nonEmpty.length === 1) {
            sortIpAddressesOrCidrRanges(nonEmpty[0], nonEmpty[0]);
          } else {
            nonEmpty.sort((a, b) => sortIpAddressesOrCidrRanges(a, b) * dir);
          }
          lines = [...nonEmpty, ...emptyLines];
        } catch {
          throw new Error("Failed to sort: input contains invalid IP addresses.");
        }
      }
      break;
    }
    case "decimal": {
      const keyed = lines.map((line) => ({ line, key: decimalKey(line) }));
      const valid = keyed.filter((item): item is { line: string; key: number } => item.key !== null);
      const invalid = keyed.filter((item) => item.key === null);
      valid.sort((a, b) => compareNumbers(a.key, b.key) * dir);
      lines = [...valid, ...invalid].map((item) => item.line);
      break;
    }
    case "hexadecimal": {
      const keyed = lines.map((line) => ({ line, key: hexKey(line) }));
      const valid = keyed.filter((item): item is { line: string; key: bigint } => item.key !== null);
      const invalid = keyed.filter((item) => item.key === null);
      valid.sort((a, b) => compareNumbers(a.key, b.key) * dir);
      lines = [...valid, ...invalid].map((item) => item.line);
      break;
    }
    case "shuffle":
      shuffleArray(lines);
      break;
    case "reverse":
      lines.reverse();
      break;
  }

  return joinLines(lines);
}
