export type QuoteType = "all" | "double" | "single" | "backtick" | "sql";

function getTargetQuotes(quoteType: Exclude<QuoteType, "sql">): Set<string> {
  switch (quoteType) {
    case "double":
      return new Set(['"']);
    case "single":
      return new Set(["'"]);
    case "backtick":
      return new Set(["`"]);
    case "all":
      return new Set(['"', "'", "`"]);
  }
}

export function escapeQuotes(
  input: string,
  direction: "escape" | "unescape",
  quoteType: QuoteType,
  preserveExistingEscapes = false,
): string {
  if (quoteType === "sql") {
    if (direction === "unescape") {
      return input.replace(/''/g, "'");
    }
    if (!preserveExistingEscapes) {
      return input.replace(/'/g, "''");
    }
    let out = "";
    for (let i = 0; i < input.length;) {
      if (input[i] === "'") {
        if (input[i + 1] === "'") {
          out += "''";
          i += 2;
        } else {
          out += "''";
          i += 1;
        }
        continue;
      }
      out += input[i];
      i += 1;
    }
    return out;
  }
  const targets = getTargetQuotes(quoteType);
  let result = "";
  let i = 0;
  while (i < input.length) {
    const ch = input[i];
    if (targets.has(ch)) {
      let backslashes = 0;
      let j = i - 1;
      while (j >= 0 && input[j] === "\\") {
        backslashes++;
        j--;
      }
      if (direction === "escape") {
        if (backslashes % 2 === 0) {
          result += "\\";
        }
        result += ch;
      } else {
        if (backslashes % 2 === 1 && result.endsWith("\\")) {
          result = result.slice(0, -1);
        }
        result += ch;
      }
    } else {
      result += ch;
    }
    i++;
  }
  return result;
}
