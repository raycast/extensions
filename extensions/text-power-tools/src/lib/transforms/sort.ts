import { compare, compareCIDR } from "ip6addr";
import semverSort from "semver-sort";
import { joinLines, splitLinesPreserveEmpty } from "../types";

export type SortMethod =
  | "caseSensitive"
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

const graphemeSegmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });
const wordSegmenter = new Intl.Segmenter(undefined, { granularity: "word" });

function countWords(text: string): number {
  let count = 0;
  for (const segment of wordSegmenter.segment(text)) {
    if (segment.isWordLike) {
      count++;
    }
  }
  return count;
}

function countGraphemes(text: string): number {
  return [...graphemeSegmenter.segment(text)].length;
}

function compareNumbers(a: number, b: number): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function shuffleArray(array: string[]): void {
  let currentIndex = array.length;
  while (currentIndex !== 0) {
    const randomIndex = Math.floor(Math.random() * currentIndex);
    currentIndex -= 1;
    const temp = array[currentIndex];
    array[currentIndex] = array[randomIndex];
    array[randomIndex] = temp;
  }
}

function sortIpAddressesOrCidrRanges(a: string, b: string): number {
  if (a.includes("/") && b.includes("/")) {
    return compareCIDR(a, b);
  }
  if (a.includes("/")) {
    return compare(a.substring(0, a.indexOf("/")), b);
  }
  if (b.includes("/")) {
    return compare(a, b.substring(0, b.indexOf("/")));
  }
  return compare(a, b);
}

export function sortLines(
  input: string,
  method: SortMethod,
  direction: "ascending" | "descending",
  column1Based = 1,
): string {
  const dir = direction === "descending" ? -1 : 1;
  const colIndex = Math.max(0, column1Based - 1);
  let lines = [...splitLinesPreserveEmpty(input)];

  const variantCollator = new Intl.Collator(undefined, { sensitivity: "variant", caseFirst: "upper" });
  const baseCollator = new Intl.Collator(undefined, { sensitivity: "base" });

  switch (method) {
    case "caseSensitive":
      lines.sort((a, b) => variantCollator.compare(a, b) * dir);
      break;
    case "caseSensitiveAtColumn":
      lines.sort((a, b) => {
        const aCol = colIndex > 0 ? a.substring(colIndex) : a;
        const bCol = colIndex > 0 ? b.substring(colIndex) : b;
        const cmp = aCol === "" && bCol === "" ? variantCollator.compare(a, b) : variantCollator.compare(aCol, bCol);
        return cmp * dir;
      });
      break;
    case "caseInsensitiveAtColumn":
      lines.sort((a, b) => {
        const aCol = colIndex > 0 ? a.substring(colIndex) : a;
        const bCol = colIndex > 0 ? b.substring(colIndex) : b;
        const cmp = aCol === "" && bCol === "" ? baseCollator.compare(a, b) : baseCollator.compare(aCol, bCol);
        return cmp * dir;
      });
      break;
    case "lengthCaseSensitive":
      lines.sort((a, b) => {
        let cmp = compareNumbers(a.length, b.length);
        if (cmp === 0) {
          cmp = variantCollator.compare(a, b);
        }
        return cmp * dir;
      });
      break;
    case "lengthCaseInsensitive":
      lines.sort((a, b) => {
        let cmp = compareNumbers(a.length, b.length);
        if (cmp === 0) {
          cmp = baseCollator.compare(a, b);
        }
        return cmp * dir;
      });
      break;
    case "wordCount":
      lines.sort((a, b) => {
        let cmp = compareNumbers(countWords(a), countWords(b));
        if (cmp === 0) {
          cmp = baseCollator.compare(a, b);
        }
        return cmp * dir;
      });
      break;
    case "graphemeCount":
      lines.sort((a, b) => {
        let cmp = compareNumbers(countGraphemes(a), countGraphemes(b));
        if (cmp === 0) {
          cmp = baseCollator.compare(a, b);
        }
        return cmp * dir;
      });
      break;
    case "lastWord": {
      const mapped = lines.map((line) => {
        const trimmed = line.trimEnd();
        const words = trimmed ? trimmed.split(/\s+/) : [];
        return { original: line, lastWord: words.length > 0 ? words[words.length - 1] : "" };
      });
      mapped.sort((a, b) => variantCollator.compare(a.lastWord, b.lastWord));
      lines = mapped.map((item) => item.original);
      if (direction === "descending") {
        lines.reverse();
      }
      break;
    }
    case "semver":
      try {
        lines = direction === "ascending" ? semverSort.asc(lines) : semverSort.desc(lines);
      } catch {
        throw new Error("Failed to sort: input contains invalid semantic version strings.");
      }
      break;
    case "ipAddress":
      try {
        lines.sort(sortIpAddressesOrCidrRanges);
        if (direction === "descending") {
          lines.reverse();
        }
      } catch {
        throw new Error("Failed to sort: input contains invalid IP addresses.");
      }
      break;
    case "decimal":
    case "hexadecimal": {
      const withNumbers: Array<[number, string]> = lines.map((line) => {
        let val = Number.NaN;
        if (method === "decimal") {
          val = line.trim() === "" ? Number.NaN : Number(line);
        } else if (/^(0x)?[0-9a-f]+$/i.test(line.trim())) {
          val = parseInt(line.trim(), 16);
        }
        return [val, line];
      });
      withNumbers.sort((a, b) => {
        if (Number.isNaN(a[0]) && Number.isNaN(b[0])) {
          return 0;
        }
        if (Number.isNaN(a[0])) {
          return 1;
        }
        if (Number.isNaN(b[0])) {
          return -1;
        }
        return compareNumbers(a[0], b[0]) * dir;
      });
      lines = withNumbers.map((item) => item[1]);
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
