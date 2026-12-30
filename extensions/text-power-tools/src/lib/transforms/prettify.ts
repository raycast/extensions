import beautify from "js-beautify";
import { format as formatSql } from "sql-formatter";
import { DuplicateKeyOccurrence, ExecutionResult } from "../types";

export type PrettifyLanguage = "json" | "sql" | "javascript" | "html" | "css" | "xml";
export type PrettifyMode = "prettify" | "minify";
export type PrettifyIndent = "2" | "4" | "tab";

interface JsonFormatResult {
  output: string;
  duplicateKeys: DuplicateKeyOccurrence[];
}

function isJsonWhitespace(code: number): boolean {
  // Strict RFC 8259 whitespace: space, tab, LF, CR.
  return code === 0x20 || code === 0x09 || code === 0x0a || code === 0x0d;
}

function isHexDigit(code: number): boolean {
  return (code >= 0x30 && code <= 0x39) || (code >= 0x41 && code <= 0x46) || (code >= 0x61 && code <= 0x66);
}

function isAsciiDigit(code: number): boolean {
  return code >= 0x30 && code <= 0x39;
}

function formatDuplicateKeySummary(duplicateKeys: DuplicateKeyOccurrence[]): string {
  return duplicateKeys
    .map((entry) => {
      const locs = entry.occurrences.map((loc) => `${loc.line}:${loc.column}`).join(", ");
      return `${JSON.stringify(entry.key)} (${locs})`;
    })
    .join("; ");
}

/**
 * Strict RFC 8259 lossless JSON parser and formatter.
 * Never reconstructs output with JSON.stringify on parsed objects and never accepts JSONC extensions.
 * Tracks decoded key names per object scope with 1-based line/column positions.
 */
function parseAndFormatJson(
  input: string,
  mode: PrettifyMode,
  indent: PrettifyIndent,
  emitOutput: boolean,
): JsonFormatResult {
  const len = input.length;
  let pos = 0;
  let line = 1;
  let column = 1;
  const minify = mode === "minify";
  const indentUnit = indent === "tab" ? "\t" : " ".repeat(Number(indent));
  const parts: string[] = [];
  const duplicateKeys: DuplicateKeyOccurrence[] = [];

  const emit = (text: string): void => {
    if (emitOutput) {
      parts.push(text);
    }
  };

  const skipWhitespace = (): void => {
    while (pos < len) {
      const code = input.charCodeAt(pos);
      if (!isJsonWhitespace(code)) {
        break;
      }
      if (code === 0x0d) {
        pos += pos + 1 < len && input.charCodeAt(pos + 1) === 0x0a ? 2 : 1;
        line += 1;
        column = 1;
      } else if (code === 0x0a) {
        pos += 1;
        line += 1;
        column = 1;
      } else {
        pos += 1;
        column += 1;
      }
    }
  };

  const syntaxError = (detail: string): Error => {
    return new Error(`Invalid JSON: ${detail} at line ${line}, column ${column}`);
  };

  const parseString = (): { raw: string; line: number; column: number } => {
    const startPos = pos;
    const startLine = line;
    const startCol = column;
    pos += 1;
    column += 1;

    while (pos < len) {
      const code = input.charCodeAt(pos);
      if (code === 0x22) {
        pos += 1;
        column += 1;
        return { raw: input.slice(startPos, pos), line: startLine, column: startCol };
      }
      if (code < 0x20) {
        throw syntaxError("Unescaped control character in string");
      }
      if (code === 0x5c) {
        pos += 1;
        column += 1;
        if (pos >= len) {
          throw syntaxError("Unterminated escape sequence in string");
        }
        const esc = input.charCodeAt(pos);
        if (
          esc === 0x22 || // "
          esc === 0x5c || // \
          esc === 0x2f || // /
          esc === 0x62 || // b
          esc === 0x66 || // f
          esc === 0x6e || // n
          esc === 0x72 || // r
          esc === 0x74 // t
        ) {
          pos += 1;
          column += 1;
        } else if (esc === 0x75) {
          pos += 1;
          column += 1;
          for (let h = 0; h < 4; h++) {
            if (pos >= len || !isHexDigit(input.charCodeAt(pos))) {
              throw syntaxError("Invalid Unicode escape sequence in string");
            }
            pos += 1;
            column += 1;
          }
        } else {
          throw syntaxError(`Invalid escape sequence "\\${input[pos]}"`);
        }
        continue;
      }
      pos += 1;
      column += 1;
    }

    throw syntaxError("Unterminated string");
  };

  const parseNumber = (): string => {
    const startPos = pos;
    if (input.charCodeAt(pos) === 0x2d) {
      pos += 1;
      column += 1;
    }
    if (pos >= len) {
      throw syntaxError("Unexpected end of number");
    }
    const firstDigit = input.charCodeAt(pos);
    if (firstDigit === 0x30) {
      pos += 1;
      column += 1;
    } else if (firstDigit >= 0x31 && firstDigit <= 0x39) {
      pos += 1;
      column += 1;
      while (pos < len && isAsciiDigit(input.charCodeAt(pos))) {
        pos += 1;
        column += 1;
      }
    } else {
      throw syntaxError("Invalid number");
    }

    if (pos < len && input.charCodeAt(pos) === 0x2e) {
      pos += 1;
      column += 1;
      if (pos >= len || !isAsciiDigit(input.charCodeAt(pos))) {
        throw syntaxError("Expected digit after decimal point");
      }
      while (pos < len && isAsciiDigit(input.charCodeAt(pos))) {
        pos += 1;
        column += 1;
      }
    }

    if (pos < len && (input.charCodeAt(pos) === 0x65 || input.charCodeAt(pos) === 0x45)) {
      pos += 1;
      column += 1;
      if (pos < len && (input.charCodeAt(pos) === 0x2b || input.charCodeAt(pos) === 0x2d)) {
        pos += 1;
        column += 1;
      }
      if (pos >= len || !isAsciiDigit(input.charCodeAt(pos))) {
        throw syntaxError("Expected digit in exponent");
      }
      while (pos < len && isAsciiDigit(input.charCodeAt(pos))) {
        pos += 1;
        column += 1;
      }
    }

    return input.slice(startPos, pos);
  };

  const parseLiteral = (literal: string): string => {
    if (!input.startsWith(literal, pos)) {
      throw syntaxError(`Unexpected token "${input[pos] ?? ""}"`);
    }
    pos += literal.length;
    column += literal.length;
    return literal;
  };

  const parseObject = (depth: number): void => {
    pos += 1;
    column += 1;
    emit("{");
    skipWhitespace();

    if (pos < len && input.charCodeAt(pos) === 0x7d) {
      pos += 1;
      column += 1;
      emit("}");
      return;
    }

    const seenKeys = new Map<string, Array<{ line: number; column: number }>>();
    const innerIndent = !minify && emitOutput ? indentUnit.repeat(depth + 1) : "";
    const outerIndent = !minify && emitOutput ? indentUnit.repeat(depth) : "";

    while (true) {
      if (pos >= len) {
        throw syntaxError("Unterminated object");
      }
      if (input.charCodeAt(pos) !== 0x22) {
        throw syntaxError(`Expected string key, got "${input[pos]}"`);
      }

      const keyTok = parseString();
      const decodedKey = JSON.parse(keyTok.raw) as string;
      const existing = seenKeys.get(decodedKey);
      if (existing) {
        existing.push({ line: keyTok.line, column: keyTok.column });
      } else {
        seenKeys.set(decodedKey, [{ line: keyTok.line, column: keyTok.column }]);
      }

      skipWhitespace();
      if (pos >= len || input.charCodeAt(pos) !== 0x3a) {
        throw syntaxError(`Expected ":" after object key, got "${input[pos] ?? "end of input"}"`);
      }
      pos += 1;
      column += 1;
      skipWhitespace();

      if (minify) {
        emit(keyTok.raw);
        emit(":");
      } else {
        emit("\n");
        emit(innerIndent);
        emit(keyTok.raw);
        emit(": ");
      }

      parseValue(depth + 1);
      skipWhitespace();

      if (pos >= len) {
        throw syntaxError("Unterminated object");
      }
      const sep = input.charCodeAt(pos);
      if (sep === 0x2c) {
        pos += 1;
        column += 1;
        emit(",");
        skipWhitespace();
        continue;
      }
      if (sep === 0x7d) {
        pos += 1;
        column += 1;
        if (!minify) {
          emit("\n");
          emit(outerIndent);
        }
        emit("}");
        break;
      }
      throw syntaxError(`Expected "," or "}" in object, got "${input[pos]}"`);
    }

    for (const [key, occurrences] of seenKeys) {
      if (occurrences.length > 1) {
        duplicateKeys.push({ key, occurrences });
      }
    }
  };

  const parseArray = (depth: number): void => {
    pos += 1;
    column += 1;
    emit("[");
    skipWhitespace();

    if (pos < len && input.charCodeAt(pos) === 0x5d) {
      pos += 1;
      column += 1;
      emit("]");
      return;
    }

    const innerIndent = !minify && emitOutput ? indentUnit.repeat(depth + 1) : "";
    const outerIndent = !minify && emitOutput ? indentUnit.repeat(depth) : "";

    while (true) {
      if (pos >= len) {
        throw syntaxError("Unterminated array");
      }
      if (!minify) {
        emit("\n");
        emit(innerIndent);
      }

      parseValue(depth + 1);
      skipWhitespace();

      if (pos >= len) {
        throw syntaxError("Unterminated array");
      }
      const sep = input.charCodeAt(pos);
      if (sep === 0x2c) {
        pos += 1;
        column += 1;
        emit(",");
        skipWhitespace();
        continue;
      }
      if (sep === 0x5d) {
        pos += 1;
        column += 1;
        if (!minify) {
          emit("\n");
          emit(outerIndent);
        }
        emit("]");
        break;
      }
      throw syntaxError(`Expected "," or "]" in array, got "${input[pos]}"`);
    }
  };

  const parseValue = (depth: number): void => {
    if (pos >= len) {
      throw syntaxError("Unexpected end of JSON input");
    }
    const code = input.charCodeAt(pos);
    if (code === 0x7b) {
      parseObject(depth);
      return;
    }
    if (code === 0x5b) {
      parseArray(depth);
      return;
    }
    if (code === 0x22) {
      emit(parseString().raw);
      return;
    }
    if (code === 0x2d || isAsciiDigit(code)) {
      emit(parseNumber());
      return;
    }
    if (code === 0x74) {
      emit(parseLiteral("true"));
      return;
    }
    if (code === 0x66) {
      emit(parseLiteral("false"));
      return;
    }
    if (code === 0x6e) {
      emit(parseLiteral("null"));
      return;
    }
    throw syntaxError(`Unexpected token "${input[pos]}"`);
  };

  skipWhitespace();
  if (pos >= len) {
    throw syntaxError("Unexpected end of JSON input");
  }
  parseValue(0);
  skipWhitespace();
  if (pos < len) {
    throw syntaxError(`Unexpected token "${input[pos]}"`);
  }

  return { output: emitOutput ? parts.join("") : "", duplicateKeys };
}

function isStrictJson(input: string): boolean {
  try {
    parseAndFormatJson(input, "minify", "2", false);
    return true;
  } catch {
    return false;
  }
}

function formatJsonResult(
  input: string,
  mode: PrettifyMode,
  indent: PrettifyIndent,
  detectedMessage?: string,
): ExecutionResult {
  const { output, duplicateKeys } = parseAndFormatJson(input, mode, indent, true);
  if (duplicateKeys.length === 0) {
    return detectedMessage ? { output, message: detectedMessage } : { output };
  }
  const summary = formatDuplicateKeySummary(duplicateKeys);
  const plural = duplicateKeys.length === 1 ? "" : "s";
  const result: ExecutionResult = {
    output,
    warning: `Duplicate JSON key${plural} detected (raw text and order preserved): ${summary}`,
    requiresManualConfirmation: true,
    confirmationReason: `JSON contains duplicate key${plural}: ${summary}. Confirm before continuing or delivering.`,
    duplicateKeys,
  };
  if (detectedMessage) {
    result.message = detectedMessage;
  }
  return result;
}

function minifySql(input: string): string {
  let out = "";
  let i = 0;
  const len = input.length;
  let pendingSpace = false;

  const appendTokenChar = (ch: string): void => {
    if (pendingSpace && out.length > 0) {
      const prev = out[out.length - 1];
      const noSpaceBefore = ch === "," || ch === ";" || ch === ")";
      const noSpaceAfter = prev === "(" || prev === ",";
      if (!noSpaceBefore && !noSpaceAfter) {
        out += " ";
      }
    }
    pendingSpace = false;
    out += ch;
  };

  while (i < len) {
    const ch = input[i];
    const next = input[i + 1];

    // Line comment: -- ...
    if (ch === "-" && next === "-") {
      i += 2;
      while (i < len && input[i] !== "\n") {
        i++;
      }
      pendingSpace = true;
      continue;
    }

    // Block comment: /* ... */
    if (ch === "/" && next === "*") {
      i += 2;
      while (i < len && !(input[i] === "*" && input[i + 1] === "/")) {
        i++;
      }
      i += 2;
      pendingSpace = true;
      continue;
    }

    // Single-quoted string (supports '' and \' escapes)
    if (ch === "'") {
      if (pendingSpace && out.length > 0) {
        const prev = out[out.length - 1];
        if (prev !== "(" && prev !== ",") {
          out += " ";
        }
      }
      pendingSpace = false;
      out += ch;
      i++;
      while (i < len) {
        const c = input[i];
        out += c;
        i++;
        if (c === "\\" && i < len) {
          out += input[i];
          i++;
        } else if (c === "'") {
          if (input[i] === "'") {
            out += input[i];
            i++;
          } else {
            break;
          }
        }
      }
      continue;
    }

    // Double-quoted identifier (supports "" escapes)
    if (ch === '"') {
      if (pendingSpace && out.length > 0) {
        const prev = out[out.length - 1];
        if (prev !== "(" && prev !== ",") {
          out += " ";
        }
      }
      pendingSpace = false;
      out += ch;
      i++;
      while (i < len) {
        const c = input[i];
        out += c;
        i++;
        if (c === '"') {
          if (input[i] === '"') {
            out += input[i];
            i++;
          } else {
            break;
          }
        }
      }
      continue;
    }

    // Backtick-quoted identifier (supports `` escapes)
    if (ch === "`") {
      if (pendingSpace && out.length > 0) {
        const prev = out[out.length - 1];
        if (prev !== "(" && prev !== ",") {
          out += " ";
        }
      }
      pendingSpace = false;
      out += ch;
      i++;
      while (i < len) {
        const c = input[i];
        out += c;
        i++;
        if (c === "`") {
          if (input[i] === "`") {
            out += input[i];
            i++;
          } else {
            break;
          }
        }
      }
      continue;
    }

    // Bracket-quoted identifier [name]
    if (ch === "[") {
      if (pendingSpace && out.length > 0) {
        const prev = out[out.length - 1];
        if (prev !== "(" && prev !== ",") {
          out += " ";
        }
      }
      pendingSpace = false;
      out += ch;
      i++;
      while (i < len) {
        const c = input[i];
        out += c;
        i++;
        if (c === "]") {
          break;
        }
      }
      continue;
    }

    // Dollar-quoted string ($tag$...$tag$)
    if (ch === "$") {
      const dollarMatch = /^\$([A-Za-z_][A-Za-z0-9_]*)?\$/.exec(input.slice(i));
      if (dollarMatch) {
        const tag = dollarMatch[0];
        if (pendingSpace && out.length > 0) {
          const prev = out[out.length - 1];
          if (prev !== "(" && prev !== ",") {
            out += " ";
          }
        }
        pendingSpace = false;
        const endIdx = input.indexOf(tag, i + tag.length);
        if (endIdx === -1) {
          out += input.slice(i);
          break;
        }
        out += input.slice(i, endIdx + tag.length);
        i = endIdx + tag.length;
        continue;
      }
    }

    // Whitespace
    if (/\s/.test(ch)) {
      pendingSpace = true;
      i++;
      continue;
    }

    appendTokenChar(ch);
    i++;
  }

  return out.trim();
}

const REGEX_PRECEDING_KEYWORDS = /* @__PURE__ */ new Set([
  "return",
  "throw",
  "case",
  "delete",
  "void",
  "typeof",
  "yield",
  "await",
  "in",
  "instanceof",
  "new",
  "of",
  "else",
  "do",
]);

const REGEX_PRECEDING_PUNCT = /* @__PURE__ */ new Set([
  "(",
  "[",
  "{",
  ",",
  ";",
  ":",
  "?",
  "=",
  "!",
  "&",
  "|",
  "^",
  "~",
  "+",
  "-",
  "*",
  "/",
  "%",
  "<",
  ">",
]);

type JsTokenKind = "ident" | "number" | "string" | "template" | "regex" | "punct";

interface JsToken {
  kind: JsTokenKind;
  value: string;
  hadNewlineBefore: boolean;
}

function isIdentStart(ch: string): boolean {
  return /[A-Za-z_$]/.test(ch);
}

function isIdentPart(ch: string): boolean {
  return /[A-Za-z0-9_$]/.test(ch);
}

function canStartRegex(prev: JsToken | undefined): boolean {
  if (!prev) {
    return true;
  }
  if (prev.kind === "punct") {
    return prev.value === "++" || prev.value === "--"
      ? false
      : REGEX_PRECEDING_PUNCT.has(prev.value[prev.value.length - 1]);
  }
  if (prev.kind === "ident") {
    return REGEX_PRECEDING_KEYWORDS.has(prev.value);
  }
  return false;
}

function readJsTemplateLiteral(input: string, start: number): { value: string; end: number } {
  let i = start + 1;
  const len = input.length;
  let braceDepth = 0;

  while (i < len) {
    const ch = input[i];
    if (braceDepth === 0) {
      if (ch === "\\") {
        i += 2;
        continue;
      }
      if (ch === "`") {
        return { value: input.slice(start, i + 1), end: i + 1 };
      }
      if (ch === "$" && input[i + 1] === "{") {
        braceDepth = 1;
        i += 2;
        continue;
      }
      i++;
      continue;
    }

    // Inside ${ ... } expression
    if (ch === "'" || ch === '"') {
      const quote = ch;
      i++;
      while (i < len) {
        if (input[i] === "\\") {
          i += 2;
          continue;
        }
        if (input[i] === quote) {
          i++;
          break;
        }
        i++;
      }
      continue;
    }
    if (ch === "`") {
      const nested = readJsTemplateLiteral(input, i);
      i = nested.end;
      continue;
    }
    if (ch === "/" && input[i + 1] === "/") {
      i += 2;
      while (i < len && input[i] !== "\n") {
        i++;
      }
      continue;
    }
    if (ch === "/" && input[i + 1] === "*") {
      i += 2;
      while (i < len && !(input[i] === "*" && input[i + 1] === "/")) {
        i++;
      }
      i += 2;
      continue;
    }
    if (ch === "{") {
      braceDepth++;
      i++;
      continue;
    }
    if (ch === "}") {
      braceDepth--;
      i++;
      continue;
    }
    i++;
  }

  return { value: input.slice(start), end: len };
}

function tokenizeJs(input: string): JsToken[] {
  const tokens: JsToken[] = [];
  let i = 0;
  const len = input.length;
  let hadNewline = false;

  const push = (kind: JsTokenKind, value: string): void => {
    tokens.push({ kind, value, hadNewlineBefore: hadNewline });
    hadNewline = false;
  };

  while (i < len) {
    const ch = input[i];
    const next = input[i + 1];

    // Whitespace
    if (/\s/.test(ch)) {
      if (ch === "\n" || ch === "\r") {
        hadNewline = true;
      }
      i++;
      continue;
    }

    // Line comment
    if (ch === "/" && next === "/") {
      i += 2;
      while (i < len && input[i] !== "\n" && input[i] !== "\r") {
        i++;
      }
      continue;
    }

    // Block comment
    if (ch === "/" && next === "*") {
      i += 2;
      while (i < len && !(input[i] === "*" && input[i + 1] === "/")) {
        if (input[i] === "\n" || input[i] === "\r") {
          hadNewline = true;
        }
        i++;
      }
      i += 2;
      continue;
    }

    // Single or double-quoted string
    if (ch === "'" || ch === '"') {
      const start = i;
      const quote = ch;
      i++;
      while (i < len) {
        if (input[i] === "\\") {
          i += 2;
          continue;
        }
        if (input[i] === quote) {
          i++;
          break;
        }
        i++;
      }
      push("string", input.slice(start, i));
      continue;
    }

    // Template literal
    if (ch === "`") {
      const tpl = readJsTemplateLiteral(input, i);
      push("template", tpl.value);
      i = tpl.end;
      continue;
    }

    // Regex literal
    if (ch === "/" && canStartRegex(tokens[tokens.length - 1])) {
      const start = i;
      i++;
      let inCharClass = false;
      while (i < len) {
        const c = input[i];
        if (c === "\\") {
          i += 2;
          continue;
        }
        if (c === "[") {
          inCharClass = true;
          i++;
          continue;
        }
        if (c === "]") {
          inCharClass = false;
          i++;
          continue;
        }
        if (c === "/" && !inCharClass) {
          i++;
          while (i < len && /[a-z]/i.test(input[i])) {
            i++;
          }
          break;
        }
        if (c === "\n" || c === "\r") {
          break;
        }
        i++;
      }
      push("regex", input.slice(start, i));
      continue;
    }

    // Identifier / keyword
    if (isIdentStart(ch)) {
      const start = i;
      i++;
      while (i < len && isIdentPart(input[i])) {
        i++;
      }
      push("ident", input.slice(start, i));
      continue;
    }

    // Number literal
    if (/[0-9]/.test(ch) || (ch === "." && next !== undefined && /[0-9]/.test(next))) {
      const start = i;
      i++;
      while (i < len && /[0-9a-fA-FxXoObBn._]/.test(input[i])) {
        i++;
      }
      if ((input[i] === "e" || input[i] === "E") && (input[i + 1] === "+" || input[i + 1] === "-")) {
        i += 2;
        while (i < len && /[0-9_]/.test(input[i])) {
          i++;
        }
      }
      push("number", input.slice(start, i));
      continue;
    }

    // Multi-char operators relevant for spacing safety
    const threeChar = input.slice(i, i + 3);
    if (
      threeChar === "===" ||
      threeChar === "!==" ||
      threeChar === ">>>" ||
      threeChar === "..." ||
      threeChar === "**="
    ) {
      push("punct", threeChar);
      i += 3;
      continue;
    }
    const twoChar = input.slice(i, i + 2);
    if (
      twoChar === "++" ||
      twoChar === "--" ||
      twoChar === "==" ||
      twoChar === "!=" ||
      twoChar === "<=" ||
      twoChar === ">=" ||
      twoChar === "&&" ||
      twoChar === "||" ||
      twoChar === "??" ||
      twoChar === "=>" ||
      twoChar === "+=" ||
      twoChar === "-=" ||
      twoChar === "*=" ||
      twoChar === "/=" ||
      twoChar === "%=" ||
      twoChar === "**" ||
      twoChar === "<<" ||
      twoChar === ">>" ||
      twoChar === "?."
    ) {
      push("punct", twoChar);
      i += 2;
      continue;
    }

    push("punct", ch);
    i++;
  }

  return tokens;
}

function isWordLikeToken(token: JsToken): boolean {
  return token.kind === "ident" || token.kind === "number";
}

function canEndStatement(token: JsToken): boolean {
  if (
    token.kind === "ident" ||
    token.kind === "number" ||
    token.kind === "string" ||
    token.kind === "template" ||
    token.kind === "regex"
  ) {
    return true;
  }
  return (
    token.value === ")" || token.value === "]" || token.value === "}" || token.value === "++" || token.value === "--"
  );
}

function canStartStatement(token: JsToken): boolean {
  if (
    token.kind === "ident" ||
    token.kind === "number" ||
    token.kind === "string" ||
    token.kind === "template" ||
    token.kind === "regex"
  ) {
    return true;
  }
  return (
    token.value === "{" || token.value === "[" || token.value === "(" || token.value === "++" || token.value === "--"
  );
}

function minifyJs(input: string): string {
  const tokens = tokenizeJs(input);
  let out = "";

  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    const prev = i > 0 ? tokens[i - 1] : undefined;

    if (prev) {
      const prevEndChar = prev.value[prev.value.length - 1];
      const currStartChar = token.value[0];

      const wordBoundary =
        (isWordLikeToken(prev) && isWordLikeToken(token)) ||
        (prev.kind === "ident" && token.kind === "regex") ||
        (prev.kind === "regex" && isWordLikeToken(token));

      const operatorCollision =
        (prevEndChar === "+" && currStartChar === "+") ||
        (prevEndChar === "-" && currStartChar === "-") ||
        (prevEndChar === "/" && (currStartChar === "/" || currStartChar === "*"));

      if (wordBoundary || operatorCollision) {
        out += " ";
      } else if (
        token.hadNewlineBefore &&
        canEndStatement(prev) &&
        canStartStatement(token) &&
        prev.value !== "else" &&
        prev.value !== "do" &&
        !(prev.kind === "ident" && REGEX_PRECEDING_KEYWORDS.has(prev.value))
      ) {
        // Preserve newline when automatic semicolon insertion (ASI) could apply.
        out += "\n";
      }
    }

    out += token.value;
  }

  return out.trim();
}

const HTML_COMMENT_OR_PRESERVED_REGEX =
  /<!--[\s\S]*?-->|<(pre|code|script|style|textarea)\b(?:"[^"]*"|'[^']*'|[^'">])*>[\s\S]*?<\/\1\s*>/gi;

function minifyHtmlChunk(chunk: string): string {
  let out = "";
  let i = 0;
  const len = chunk.length;

  while (i < len) {
    if (chunk[i] === "<") {
      // Tag: collapse whitespace between attributes while preserving quoted values.
      let tag = "<";
      i++;
      let inQuote: string | null = null;
      let pendingSpace = false;
      while (i < len) {
        const ch = chunk[i];
        if (inQuote) {
          tag += ch;
          if (ch === inQuote) {
            inQuote = null;
          }
          i++;
          continue;
        }
        if (ch === '"' || ch === "'") {
          if (pendingSpace) {
            tag += " ";
            pendingSpace = false;
          }
          inQuote = ch;
          tag += ch;
          i++;
          continue;
        }
        if (/\s/.test(ch)) {
          pendingSpace = true;
          i++;
          continue;
        }
        if (ch === ">") {
          tag += ">";
          i++;
          break;
        }
        if (pendingSpace && ch !== "/") {
          tag += " ";
        }
        pendingSpace = false;
        tag += ch;
        i++;
      }
      out += tag;
      continue;
    }

    const nextTag = chunk.indexOf("<", i);
    const text = nextTag === -1 ? chunk.slice(i) : chunk.slice(i, nextTag);
    out += text.replace(/\s+/g, " ");
    i = nextTag === -1 ? len : nextTag;
  }

  return out;
}

function minifyHtml(input: string): string {
  const parts: Array<{ preserved: boolean; text: string }> = [];
  let cursor = 0;
  HTML_COMMENT_OR_PRESERVED_REGEX.lastIndex = 0;

  while (cursor < input.length) {
    const match = HTML_COMMENT_OR_PRESERVED_REGEX.exec(input);
    if (!match) {
      const minified = minifyHtmlChunk(input.slice(cursor));
      const last = parts[parts.length - 1];
      if (last && !last.preserved) {
        last.text += minified;
      } else {
        parts.push({ preserved: false, text: minified });
      }
      break;
    }

    if (match.index > cursor) {
      const minified = minifyHtmlChunk(input.slice(cursor, match.index));
      const last = parts[parts.length - 1];
      if (last && !last.preserved) {
        last.text += minified;
      } else {
        parts.push({ preserved: false, text: minified });
      }
    }

    const fullMatch = match[0];
    if (!fullMatch.startsWith("<!--")) {
      parts.push({ preserved: true, text: fullMatch });
    }
    cursor = match.index + fullMatch.length;
  }

  return parts
    .map((part, i) => {
      if (part.preserved) {
        return part.text;
      }
      let text = part.text.replace(/>\s+</g, "><");
      const prevPreserved = i > 0 && parts[i - 1].preserved;
      const nextPreserved = i < parts.length - 1 && parts[i + 1].preserved;
      if (prevPreserved && nextPreserved && /^\s+$/.test(text)) {
        return "";
      }
      if (prevPreserved) {
        text = text.replace(/^\s+</, "<");
      }
      if (nextPreserved) {
        text = text.replace(/>\s+$/, ">");
      }
      if (i === 0) {
        text = text.trimStart();
      }
      if (i === parts.length - 1) {
        text = text.trimEnd();
      }
      return text;
    })
    .join("");
}

const CSS_TRIM_AROUND = /* @__PURE__ */ new Set(["{", "}", ":", ";", ","]);

function minifyCss(input: string): string {
  let out = "";
  let i = 0;
  const len = input.length;
  let pendingSpace = false;

  while (i < len) {
    const ch = input[i];
    const next = input[i + 1];

    // Block comment: /* ... */
    if (ch === "/" && next === "*") {
      i += 2;
      while (i < len && !(input[i] === "*" && input[i + 1] === "/")) {
        i++;
      }
      i += 2;
      pendingSpace = true;
      continue;
    }

    // Quoted string
    if (ch === '"' || ch === "'") {
      if (pendingSpace && out.length > 0 && !CSS_TRIM_AROUND.has(out[out.length - 1])) {
        out += " ";
      }
      pendingSpace = false;
      const quote = ch;
      out += ch;
      i++;
      while (i < len) {
        const c = input[i];
        out += c;
        i++;
        if (c === "\\" && i < len) {
          out += input[i];
          i++;
        } else if (c === quote) {
          break;
        }
      }
      continue;
    }

    // Whitespace
    if (/\s/.test(ch)) {
      pendingSpace = true;
      i++;
      continue;
    }

    if (CSS_TRIM_AROUND.has(ch)) {
      pendingSpace = false;
      out += ch;
      i++;
      continue;
    }

    if (pendingSpace && out.length > 0 && !CSS_TRIM_AROUND.has(out[out.length - 1])) {
      out += " ";
    }
    pendingSpace = false;
    out += ch;
    i++;
  }

  return out.trim();
}

type XmlToken = {
  kind: "declaration" | "comment" | "cdata" | "doctype" | "open" | "close" | "selfClose" | "text";
  raw: string;
};

function readXmlTagEnd(input: string, start: number): number {
  let i = start;
  const len = input.length;
  let inQuote: string | null = null;
  while (i < len) {
    const ch = input[i];
    if (inQuote) {
      if (ch === inQuote) {
        inQuote = null;
      }
      i++;
      continue;
    }
    if (ch === '"' || ch === "'") {
      inQuote = ch;
      i++;
      continue;
    }
    if (ch === ">") {
      return i + 1;
    }
    i++;
  }
  return len;
}

function readXmlDoctypeEnd(input: string, start: number): number {
  let i = start;
  const len = input.length;
  let inQuote: string | null = null;
  let bracketDepth = 0;
  while (i < len) {
    const ch = input[i];
    if (inQuote) {
      if (ch === inQuote) {
        inQuote = null;
      }
      i++;
      continue;
    }
    if (ch === '"' || ch === "'") {
      inQuote = ch;
      i++;
      continue;
    }
    if (ch === "[") {
      bracketDepth++;
      i++;
      continue;
    }
    if (ch === "]" && bracketDepth > 0) {
      bracketDepth--;
      i++;
      continue;
    }
    if (ch === ">" && bracketDepth === 0) {
      return i + 1;
    }
    i++;
  }
  return len;
}

function tokenizeXml(input: string): XmlToken[] {
  const tokens: XmlToken[] = [];
  let i = 0;
  const len = input.length;

  while (i < len) {
    if (input[i] !== "<") {
      const next = input.indexOf("<", i);
      const end = next === -1 ? len : next;
      tokens.push({ kind: "text", raw: input.slice(i, end) });
      i = end;
      continue;
    }

    if (input.startsWith("<!--", i)) {
      const closeIdx = input.indexOf("-->", i + 4);
      const end = closeIdx === -1 ? len : closeIdx + 3;
      tokens.push({ kind: "comment", raw: input.slice(i, end) });
      i = end;
      continue;
    }

    if (input.startsWith("<![CDATA[", i)) {
      const closeIdx = input.indexOf("]]>", i + 9);
      const end = closeIdx === -1 ? len : closeIdx + 3;
      tokens.push({ kind: "cdata", raw: input.slice(i, end) });
      i = end;
      continue;
    }

    if (input.startsWith("<?", i)) {
      const closeIdx = input.indexOf("?>", i + 2);
      const end = closeIdx === -1 ? len : closeIdx + 2;
      tokens.push({ kind: "declaration", raw: input.slice(i, end) });
      i = end;
      continue;
    }

    if (input.startsWith("<!", i)) {
      const end = readXmlDoctypeEnd(input, i + 2);
      tokens.push({ kind: "doctype", raw: input.slice(i, end) });
      i = end;
      continue;
    }

    if (input.startsWith("</", i)) {
      const end = readXmlTagEnd(input, i + 2);
      tokens.push({ kind: "close", raw: input.slice(i, end) });
      i = end;
      continue;
    }

    const end = readXmlTagEnd(input, i + 1);
    const raw = input.slice(i, end);
    const isSelfClose = raw.endsWith("/>");
    tokens.push({ kind: isSelfClose ? "selfClose" : "open", raw });
    i = end;
  }

  return tokens;
}

function normalizeXmlTagWhitespace(raw: string): string {
  let out = "";
  let i = 0;
  const len = raw.length;
  let inQuote: string | null = null;
  let pendingSpace = false;

  while (i < len) {
    const ch = raw[i];
    if (inQuote) {
      out += ch;
      if (ch === inQuote) {
        inQuote = null;
      }
      i++;
      continue;
    }
    if (ch === '"' || ch === "'") {
      if (pendingSpace) {
        out += " ";
        pendingSpace = false;
      }
      inQuote = ch;
      out += ch;
      i++;
      continue;
    }
    if (/\s/.test(ch)) {
      pendingSpace = true;
      i++;
      continue;
    }
    if (pendingSpace && ch !== ">" && ch !== "/") {
      out += " ";
    }
    pendingSpace = false;
    out += ch;
    i++;
  }

  return out;
}

function formatXml(input: string, indentUnit: string): string {
  const tokens = tokenizeXml(input);
  const lines: string[] = [];
  let depth = 0;

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    const indent = indentUnit.repeat(depth);

    if (tok.kind === "text") {
      if (tok.raw.trim() === "") {
        continue;
      }
      lines.push(`${indent}${tok.raw.trim()}`);
      continue;
    }

    if (tok.kind === "declaration" || tok.kind === "doctype" || tok.kind === "comment" || tok.kind === "cdata") {
      lines.push(`${indent}${tok.raw}`);
      continue;
    }

    if (tok.kind === "selfClose") {
      lines.push(`${indent}${tok.raw}`);
      continue;
    }

    if (tok.kind === "close") {
      depth = Math.max(0, depth - 1);
      lines.push(`${indentUnit.repeat(depth)}${tok.raw}`);
      continue;
    }

    // tok.kind === "open"
    const next = tokens[i + 1];
    const afterNext = tokens[i + 2];

    // Inline <tag></tag>
    if (next && next.kind === "close") {
      lines.push(`${indent}${tok.raw}${next.raw}`);
      i += 1;
      continue;
    }

    // Inline <tag>text</tag> (or whitespace-only between empty tags)
    if (next && next.kind === "text" && afterNext && afterNext.kind === "close") {
      const inner = next.raw.trim() === "" ? "" : next.raw.includes("\n") ? next.raw.trim() : next.raw;
      lines.push(`${indent}${tok.raw}${inner}${afterNext.raw}`);
      i += 2;
      continue;
    }

    lines.push(`${indent}${tok.raw}`);
    depth += 1;
  }

  return lines.join("\n");
}

function minifyXml(input: string): string {
  const tokens = tokenizeXml(input);
  const parts: string[] = [];

  for (const tok of tokens) {
    if (tok.kind === "comment") {
      continue;
    }
    if (tok.kind === "text") {
      if (tok.raw.trim() === "") {
        continue;
      }
      parts.push(tok.raw);
      continue;
    }
    if (tok.kind === "open" || tok.kind === "close" || tok.kind === "selfClose" || tok.kind === "declaration") {
      parts.push(normalizeXmlTagWhitespace(tok.raw));
      continue;
    }
    // Preserve CDATA and DOCTYPE verbatim
    parts.push(tok.raw);
  }

  return parts.join("");
}

const SQL_LEADING_COMMENTS = /^(?:\s*(?:--[^\n]*(?:\n|$)|\/\*[\s\S]*?\*\/))*/;
const SQL_START_REGEX =
  /^(?:WITH\b[\s\S]*\bSELECT\b|SELECT\b|INSERT\s+INTO\b|UPDATE\b[\s\S]*\bSET\b|DELETE\s+FROM\b|CREATE\s+(?:OR\s+REPLACE\s+)?(?:TEMP(?:ORARY)?\s+)?(?:TABLE|VIEW|INDEX|DATABASE|SCHEMA|FUNCTION|PROCEDURE|TRIGGER)\b|ALTER\s+(?:TABLE|VIEW|INDEX|DATABASE|SCHEMA)\b|DROP\s+(?:TABLE|VIEW|INDEX|DATABASE|SCHEMA)\b|TRUNCATE\s+(?:TABLE\s+)?\w|MERGE\s+INTO\b|GRANT\b|REVOKE\b|EXPLAIN\b|BEGIN\b|COMMIT\b|ROLLBACK\b)/i;
const HTML_TAG_REGEX =
  /<(?:!DOCTYPE\s+html\b|\/?(?:html|head|body|div|span|p|script|style|section|article|header|footer|main|nav|aside|ul|ol|li|table|thead|tbody|tr|td|th|form|input|textarea|select|option|button|label|img|br|hr|meta|link|title|h[1-6]|pre|code|canvas|iframe)\b|a\b[^>]*\bhref=)/i;
const JS_SYNTAX_REGEX =
  /(?:^|[;\n{])\s*(?:export\s+)?(?:default\s+)?(?:async\s+)?(?:function\b|class\b|const\s+[\w{[]|let\s+[\w{[]|var\s+[\w{[]|import\s+|return\b|if\s*\(|for\s*\(|while\s*\(|switch\s*\(|try\s*\{)|=>|\bconsole\.\w+\s*\(|\bmodule\.exports\b|\brequire\s*\(|\b(?:document|window)\.\w+/m;
const CSS_AT_RULE_REGEX = /^\s*@(?:media|import|keyframes|supports|font-face|layer|container|charset|namespace)\b/m;
const CSS_RULE_REGEX = /(?:^|[}\s])[.#*:a-zA-Z[][^{};]*\{\s*(?:--[a-zA-Z0-9-]+|[a-zA-Z-]+)\s*:\s*[^;{}]+(?:;|\s*\})/;

export function detectCodeLanguage(input: string): PrettifyLanguage | null {
  const trimmed = input.trim();
  if (trimmed.length === 0) {
    return null;
  }

  // 1. Valid JSON
  const first = trimmed[0];
  if (
    first === "{" ||
    first === "[" ||
    first === '"' ||
    first === "-" ||
    (first >= "0" && first <= "9") ||
    trimmed === "true" ||
    trimmed === "false" ||
    trimmed === "null"
  ) {
    if (isStrictJson(trimmed)) {
      return "json";
    }
  }

  // 2. XML vs HTML
  if (/^<\?xml\b/i.test(trimmed)) {
    return "xml";
  }
  if (/^<!DOCTYPE\s+html\b/i.test(trimmed) || HTML_TAG_REGEX.test(trimmed)) {
    return "html";
  }
  if (
    /^<!DOCTYPE\b/i.test(trimmed) ||
    /^<[a-zA-Z][\w:-]*(?:\s[^>]*)?(?:\/>|>[\s\S]*<\/[a-zA-Z][\w:-]*\s*>)/.test(trimmed)
  ) {
    return "xml";
  }

  // 3. SQL (strip leading SQL comments first)
  const sqlCandidate = trimmed.replace(SQL_LEADING_COMMENTS, "").trimStart();
  if (SQL_START_REGEX.test(sqlCandidate)) {
    return "sql";
  }

  // 4. JavaScript (checked before CSS because both use braces)
  if (JS_SYNTAX_REGEX.test(trimmed)) {
    return "javascript";
  }

  // 5. CSS
  if (CSS_AT_RULE_REGEX.test(trimmed) || CSS_RULE_REGEX.test(trimmed)) {
    return "css";
  }

  return null;
}

export function prettifyMinify(
  input: string,
  language: PrettifyLanguage | "auto",
  mode: PrettifyMode,
  indent: PrettifyIndent,
): ExecutionResult {
  if (input.trim().length === 0) {
    return { output: "" };
  }

  let resolvedLanguage: PrettifyLanguage;
  let detectedMessage: string | undefined;
  if (language === "auto") {
    const detected = detectCodeLanguage(input);
    if (!detected) {
      throw new Error("Could not auto-detect code language. Please select a language explicitly.");
    }
    resolvedLanguage = detected;
    detectedMessage = `Detected language: ${detected}`;
  } else {
    resolvedLanguage = language;
  }

  if (resolvedLanguage === "json") {
    return formatJsonResult(input, mode, indent, detectedMessage);
  }

  const useTabs = indent === "tab";
  const indentSize = useTabs ? 2 : Number(indent);

  const format = (): string => {
    switch (resolvedLanguage) {
      case "sql":
        if (mode === "minify") {
          return minifySql(input);
        }
        return formatSql(input, {
          tabWidth: indentSize,
          useTabs,
        });
      case "javascript":
        if (mode === "minify") {
          return minifyJs(input);
        }
        return beautify.js(input, useTabs ? { indent_with_tabs: true } : { indent_size: indentSize, indent_char: " " });
      case "html":
        if (mode === "minify") {
          return minifyHtml(input);
        }
        return beautify.html(
          input,
          useTabs ? { indent_with_tabs: true } : { indent_size: indentSize, indent_char: " " },
        );
      case "css":
        if (mode === "minify") {
          return minifyCss(input);
        }
        return beautify.css(
          input,
          useTabs ? { indent_with_tabs: true } : { indent_size: indentSize, indent_char: " " },
        );
      case "xml":
        if (mode === "minify") {
          return minifyXml(input);
        }
        return formatXml(input, useTabs ? "\t" : " ".repeat(indentSize));
    }
  };

  const output = format();
  return detectedMessage ? { output, message: detectedMessage } : { output };
}
