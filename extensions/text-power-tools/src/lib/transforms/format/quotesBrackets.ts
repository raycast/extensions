export type ToggleQuotesBracketsMode =
  | "quotesSingleDouble"
  | "quotesCycle"
  | "quotesGuillemets"
  | "bracketsRoundSquare"
  | "bracketsSquareCurly"
  | "bracketsRoundCurly"
  | "bracketsAngle"
  | "customPair";

export interface ToggleQuotesBracketsOptions {
  customOpen?: string;
  customClose?: string;
}

const BRACKET_MAPS: Record<
  Exclude<ToggleQuotesBracketsMode, "quotesSingleDouble" | "quotesCycle" | "quotesGuillemets" | "customPair">,
  Record<string, string>
> = {
  bracketsRoundSquare: { "(": "[", ")": "]", "[": "(", "]": ")" },
  bracketsSquareCurly: { "[": "{", "]": "}", "{": "[", "}": "]" },
  bracketsRoundCurly: { "(": "{", ")": "}", "{": "(", "}": ")" },
  bracketsAngle: { "<": "[", ">": "]", "[": "<", "]": ">" },
};

const QUOTE_NEXT_MAP: Record<"quotesSingleDouble" | "quotesCycle", Record<string, string>> = {
  quotesSingleDouble: { "'": '"', '"': "'" },
  quotesCycle: { "'": '"', '"': "`", "`": "'" },
};

function findClosingQuote(text: string, openIndex: number, quoteChar: string, allowMultiline: boolean): number {
  for (let i = openIndex + 1; i < text.length; i++) {
    const ch = text[i];
    if (!allowMultiline && (ch === "\n" || ch === "\r")) {
      return -1;
    }
    if (ch === "\\") {
      i++;
      continue;
    }
    if (ch === quoteChar) {
      return i;
    }
  }
  return -1;
}

function transformQuotedBody(body: string, fromQuote: string, toQuote: string): string {
  let out = "";
  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (ch === "\\" && i + 1 < body.length) {
      const next = body[i + 1];
      if (next === fromQuote) {
        out += fromQuote;
      } else {
        out += ch + next;
      }
      i++;
      continue;
    }
    if (ch === toQuote) {
      out += `\\${toQuote}`;
    } else {
      out += ch;
    }
  }
  return out;
}

function toggleQuotes(input: string, mode: "quotesSingleDouble" | "quotesCycle"): string {
  const nextMap = QUOTE_NEXT_MAP[mode];
  let out = "";
  let i = 0;
  while (i < input.length) {
    const ch = input[i];
    if (ch === "\\" && i + 1 < input.length) {
      out += ch + input[i + 1];
      i += 2;
      continue;
    }
    const targetQuote = nextMap[ch];
    if (targetQuote) {
      const allowMultiline = ch === "`";
      const closeIndex = findClosingQuote(input, i, ch, allowMultiline);
      if (closeIndex !== -1) {
        const body = input.slice(i + 1, closeIndex);
        out += targetQuote + transformQuotedBody(body, ch, targetQuote) + targetQuote;
        i = closeIndex + 1;
        continue;
      }
    }
    out += ch;
    i++;
  }
  return out;
}

function findClosingGuillemet(text: string, openIndex: number): number {
  let depth = 1;
  for (let i = openIndex + 1; i < text.length; i++) {
    const ch = text[i];
    if (ch === "\n" || ch === "\r") {
      return -1;
    }
    if (ch === "«") {
      depth++;
    } else if (ch === "»") {
      depth--;
      if (depth === 0) {
        return i;
      }
    }
  }
  return -1;
}

function unescapeSameQuote(body: string, quoteChar: string): string {
  let out = "";
  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (ch === "\\" && i + 1 < body.length) {
      const next = body[i + 1];
      if (next === quoteChar) {
        out += quoteChar;
      } else {
        out += ch + next;
      }
      i++;
      continue;
    }
    out += ch;
  }
  return out;
}

function escapeDoubleQuote(body: string): string {
  let out = "";
  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (ch === "\\" && i + 1 < body.length) {
      out += ch + body[i + 1];
      i++;
      continue;
    }
    if (ch === '"') {
      out += '\\"';
    } else {
      out += ch;
    }
  }
  return out;
}

function toggleGuillemets(input: string): string {
  let out = "";
  let i = 0;
  while (i < input.length) {
    const ch = input[i];
    if (ch === "\\" && i + 1 < input.length) {
      out += ch + input[i + 1];
      i += 2;
      continue;
    }
    if (ch === "«") {
      const closeIndex = findClosingGuillemet(input, i);
      if (closeIndex !== -1) {
        const body = input.slice(i + 1, closeIndex);
        out += `"${escapeDoubleQuote(body)}"`;
        i = closeIndex + 1;
        continue;
      }
    } else if (ch === '"' || ch === "'") {
      if (ch === "'") {
        const prev = i > 0 ? input[i - 1] : "";
        const next = i + 1 < input.length ? input[i + 1] : "";
        if (/\p{L}|\p{N}/u.test(prev) && /\p{L}|\p{N}/u.test(next)) {
          out += ch;
          i++;
          continue;
        }
      }
      const closeIndex = findClosingQuote(input, i, ch, false);
      if (closeIndex !== -1) {
        const body = input.slice(i + 1, closeIndex);
        out += `«${unescapeSameQuote(body, ch)}»`;
        i = closeIndex + 1;
        continue;
      }
    }
    out += ch;
    i++;
  }
  return out;
}

function isWrappedByCustomPair(text: string, open: string, close: string): boolean {
  if (!text.startsWith(open) || !text.endsWith(close) || text.length < open.length + close.length) {
    return false;
  }
  if (open === close) {
    return true;
  }
  // Ensure the opening delimiter matches the closing delimiter at the very end (not e.g. "【a】 and 【b】").
  let depth = 0;
  let i = 0;
  while (i <= text.length - Math.min(open.length, close.length)) {
    if (text.startsWith(open, i)) {
      depth += 1;
      i += open.length;
      continue;
    }
    if (text.startsWith(close, i)) {
      depth -= 1;
      const endPos = i + close.length;
      if (depth === 0) {
        return endPos === text.length;
      }
      i = endPos;
      continue;
    }
    i += 1;
  }
  return false;
}

function toggleCustomPair(input: string, open: string, close: string): string {
  return input
    .split("\n")
    .map((line) => {
      if (isWrappedByCustomPair(line, open, close)) {
        return line.slice(open.length, line.length - close.length);
      }
      return `${open}${line}${close}`;
    })
    .join("\n");
}

export function toggleQuotesBrackets(
  input: string,
  mode: ToggleQuotesBracketsMode,
  options: ToggleQuotesBracketsOptions = {},
): string {
  const customOpen = options.customOpen ?? "";
  const customClose = options.customClose ?? "";
  if (mode === "customPair" || customOpen !== "" || customClose !== "") {
    if (!customOpen || !customClose) {
      throw new Error("Both Custom Opening and Custom Closing delimiters are required.");
    }
    return toggleCustomPair(input, customOpen, customClose);
  }
  if (mode === "quotesGuillemets") {
    return toggleGuillemets(input);
  }
  if (mode === "quotesSingleDouble" || mode === "quotesCycle") {
    return toggleQuotes(input, mode);
  }
  const map = BRACKET_MAPS[mode];
  let out = "";
  for (const ch of input) {
    out += map[ch] ?? ch;
  }
  return out;
}
