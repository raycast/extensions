export type JsonSortIndent = "2" | "4" | "minify";

function isWhiteSpace(ch: number): boolean {
  return ch === 0x20 || ch === 0x09;
}

function isLineBreak(ch: number): boolean {
  return ch === 0x0a || ch === 0x0d;
}

function isDigit(ch: number): boolean {
  return ch >= 0x30 && ch <= 0x39;
}

function isHexDigit(ch: number): boolean {
  return (ch >= 0x30 && ch <= 0x39) || (ch >= 0x41 && ch <= 0x46) || (ch >= 0x61 && ch <= 0x66);
}

function isDelimiter(ch: number): boolean {
  if (isWhiteSpace(ch) || isLineBreak(ch)) {
    return true;
  }
  switch (ch) {
    case 0x7b: // {
    case 0x7d: // }
    case 0x5b: // [
    case 0x5d: // ]
    case 0x22: // "
    case 0x3a: // :
    case 0x2c: // ,
    case 0x2f: // /
      return true;
    default:
      return false;
  }
}

interface CommentToken {
  kind: "line" | "block";
  raw: string;
  startLine: number;
  endLine: number;
  startCol: number;
}

interface SyntaxToken {
  kind:
    | "openBrace"
    | "closeBrace"
    | "openBracket"
    | "closeBracket"
    | "comma"
    | "colon"
    | "null"
    | "true"
    | "false"
    | "string"
    | "number";
  raw: string;
  decoded?: string;
  startLine: number;
  endLine: number;
  startCol: number;
}

type ScanToken = CommentToken | SyntaxToken;

interface JsoncProperty {
  key: string;
  rawKey: string;
  leadingComments: CommentToken[];
  beforeColonComments: CommentToken[];
  afterColonComments: CommentToken[];
  value: JsoncValue;
  trailingComments: CommentToken[];
}

interface JsoncArrayElement {
  leadingComments: CommentToken[];
  value: JsoncValue;
  trailingComments: CommentToken[];
}

interface JsoncObjectNode {
  kind: "object";
  properties: JsoncProperty[];
  openComments: CommentToken[];
  innerComments: CommentToken[];
  hasTrailingComma: boolean;
  startLine: number;
  endLine: number;
}

interface JsoncArrayNode {
  kind: "array";
  elements: JsoncArrayElement[];
  openComments: CommentToken[];
  innerComments: CommentToken[];
  hasTrailingComma: boolean;
  startLine: number;
  endLine: number;
}

interface JsoncPrimitiveNode {
  kind: "primitive";
  raw: string;
  startLine: number;
  endLine: number;
}

type JsoncValue = JsoncObjectNode | JsoncArrayNode | JsoncPrimitiveNode;

interface JsoncDocument {
  leadingComments: CommentToken[];
  root: JsoncValue;
  trailingComments: CommentToken[];
}

function isComment(token: ScanToken): token is CommentToken {
  return token.kind === "line" || token.kind === "block";
}

function tokenizeJsonc(input: string): ScanToken[] {
  const len = input.length;
  const tokens: ScanToken[] = [];
  let pos = 0;
  let line = 0;
  let lineStartOffset = 0;

  while (pos < len) {
    const ch = input.charCodeAt(pos);

    if (isWhiteSpace(ch)) {
      pos += 1;
      while (pos < len && isWhiteSpace(input.charCodeAt(pos))) {
        pos += 1;
      }
      continue;
    }

    if (isLineBreak(ch)) {
      if (ch === 0x0d && pos + 1 < len && input.charCodeAt(pos + 1) === 0x0a) {
        pos += 2;
      } else {
        pos += 1;
      }
      line += 1;
      lineStartOffset = pos;
      continue;
    }

    const offset = pos;
    const startCol = offset - lineStartOffset;

    switch (ch) {
      case 0x7b: // {
        pos += 1;
        tokens.push({ kind: "openBrace", raw: "{", startLine: line, endLine: line, startCol });
        continue;
      case 0x7d: // }
        pos += 1;
        tokens.push({ kind: "closeBrace", raw: "}", startLine: line, endLine: line, startCol });
        continue;
      case 0x5b: // [
        pos += 1;
        tokens.push({ kind: "openBracket", raw: "[", startLine: line, endLine: line, startCol });
        continue;
      case 0x5d: // ]
        pos += 1;
        tokens.push({ kind: "closeBracket", raw: "]", startLine: line, endLine: line, startCol });
        continue;
      case 0x2c: // ,
        pos += 1;
        tokens.push({ kind: "comma", raw: ",", startLine: line, endLine: line, startCol });
        continue;
      case 0x3a: // :
        pos += 1;
        tokens.push({ kind: "colon", raw: ":", startLine: line, endLine: line, startCol });
        continue;
      case 0x2f: {
        // /
        const next = pos + 1 < len ? input.charCodeAt(pos + 1) : -1;
        if (next === 0x2f) {
          pos += 2;
          while (pos < len && !isLineBreak(input.charCodeAt(pos))) {
            pos += 1;
          }
          const raw = input.slice(offset, pos);
          tokens.push({ kind: "line", raw, startLine: line, endLine: line, startCol });
          continue;
        }
        if (next === 0x2a) {
          const startLine = line;
          pos += 2;
          let closed = false;
          while (pos < len) {
            const c = input.charCodeAt(pos);
            if (c === 0x2a && pos + 1 < len && input.charCodeAt(pos + 1) === 0x2f) {
              pos += 2;
              closed = true;
              break;
            }
            if (c === 0x0d) {
              pos += pos + 1 < len && input.charCodeAt(pos + 1) === 0x0a ? 2 : 1;
              line += 1;
              lineStartOffset = pos;
              continue;
            }
            if (c === 0x0a) {
              pos += 1;
              line += 1;
              lineStartOffset = pos;
              continue;
            }
            pos += 1;
          }
          if (!closed) {
            throw new Error(`Invalid JSON: unexpected end of comment at position ${offset}.`);
          }
          const raw = input.slice(offset, pos).replace(/\r\n|\r/g, "\n");
          tokens.push({ kind: "block", raw, startLine, endLine: line, startCol });
          continue;
        }
        throw new Error(`Invalid JSON: unexpected token "/" at position ${offset}.`);
      }
      case 0x22: {
        // "
        pos += 1;
        let closed = false;
        while (pos < len) {
          const c = input.charCodeAt(pos);
          if (c === 0x22) {
            pos += 1;
            closed = true;
            break;
          }
          if (c === 0x5c) {
            pos += 1;
            if (pos >= len) {
              throw new Error(`Invalid JSON: unexpected end of string at position ${offset}.`);
            }
            const esc = input.charCodeAt(pos);
            pos += 1;
            switch (esc) {
              case 0x22: // "
              case 0x5c: // \
              case 0x2f: // /
              case 0x62: // b
              case 0x66: // f
              case 0x6e: // n
              case 0x72: // r
              case 0x74: // t
                break;
              case 0x75: // u
                if (
                  pos + 4 > len ||
                  !isHexDigit(input.charCodeAt(pos)) ||
                  !isHexDigit(input.charCodeAt(pos + 1)) ||
                  !isHexDigit(input.charCodeAt(pos + 2)) ||
                  !isHexDigit(input.charCodeAt(pos + 3))
                ) {
                  throw new Error(`Invalid JSON: invalid unicode escape sequence at position ${offset}.`);
                }
                pos += 4;
                break;
              default:
                throw new Error(`Invalid JSON: invalid escape character at position ${offset}.`);
            }
            continue;
          }
          if (c <= 0x1f) {
            if (isLineBreak(c)) {
              throw new Error(`Invalid JSON: unexpected end of string at position ${offset}.`);
            }
            throw new Error(`Invalid JSON: invalid character at position ${offset}.`);
          }
          pos += 1;
        }
        if (!closed) {
          throw new Error(`Invalid JSON: unexpected end of string at position ${offset}.`);
        }
        const raw = input.slice(offset, pos);
        let decoded: string;
        try {
          decoded = JSON.parse(raw) as string;
        } catch (err) {
          throw new Error(`Invalid JSON: ${err instanceof Error ? err.message : String(err)}`);
        }
        tokens.push({
          kind: "string",
          raw: JSON.stringify(decoded),
          decoded,
          startLine: line,
          endLine: line,
          startCol,
        });
        continue;
      }
      default:
        break;
    }

    if (ch === 0x2d || isDigit(ch)) {
      if (ch === 0x2d) {
        pos += 1;
        if (pos >= len || !isDigit(input.charCodeAt(pos))) {
          throw new Error(`Invalid JSON: unexpected token "-" at position ${offset}.`);
        }
      }

      if (input.charCodeAt(pos) === 0x30) {
        pos += 1;
      } else {
        while (pos < len && isDigit(input.charCodeAt(pos))) {
          pos += 1;
        }
      }

      if (pos < len && input.charCodeAt(pos) === 0x2e) {
        pos += 1;
        if (pos >= len || !isDigit(input.charCodeAt(pos))) {
          throw new Error(`Invalid JSON: unexpected end of number at position ${offset}.`);
        }
        while (pos < len && isDigit(input.charCodeAt(pos))) {
          pos += 1;
        }
      }

      if (pos < len && (input.charCodeAt(pos) === 0x65 || input.charCodeAt(pos) === 0x45)) {
        pos += 1;
        if (pos < len && (input.charCodeAt(pos) === 0x2b || input.charCodeAt(pos) === 0x2d)) {
          pos += 1;
        }
        if (pos >= len || !isDigit(input.charCodeAt(pos))) {
          throw new Error(`Invalid JSON: unexpected end of number at position ${offset}.`);
        }
        while (pos < len && isDigit(input.charCodeAt(pos))) {
          pos += 1;
        }
      }

      const raw = input.slice(offset, pos);
      let parsed: number;
      try {
        parsed = JSON.parse(raw) as number;
      } catch (err) {
        throw new Error(`Invalid JSON: ${err instanceof Error ? err.message : String(err)}`);
      }
      tokens.push({ kind: "number", raw: JSON.stringify(parsed), startLine: line, endLine: line, startCol });
      continue;
    }

    pos += 1;
    while (pos < len && !isDelimiter(input.charCodeAt(pos))) {
      pos += 1;
    }
    const word = input.slice(offset, pos);
    switch (word) {
      case "true":
        tokens.push({ kind: "true", raw: word, startLine: line, endLine: line, startCol });
        break;
      case "false":
        tokens.push({ kind: "false", raw: word, startLine: line, endLine: line, startCol });
        break;
      case "null":
        tokens.push({ kind: "null", raw: word, startLine: line, endLine: line, startCol });
        break;
      default:
        throw new Error(`Invalid JSON: unexpected token "${word}" at position ${offset}.`);
    }
  }

  return tokens;
}

function parseJsoncDocument(tokens: ScanToken[]): JsoncDocument {
  let pos = 0;

  const peek = (offset = 0): ScanToken | undefined => tokens[pos + offset];

  const collectComments = (): CommentToken[] => {
    const out: CommentToken[] = [];
    while (pos < tokens.length) {
      const tok = tokens[pos];
      if (!isComment(tok)) {
        break;
      }
      out.push(tok);
      pos += 1;
    }
    return out;
  };

  const peekNextNonComment = (fromPos: number): SyntaxToken | undefined => {
    let i = fromPos;
    while (i < tokens.length) {
      const tok = tokens[i];
      if (!isComment(tok)) {
        return tok;
      }
      i += 1;
    }
    return undefined;
  };

  const collectOpenComments = (openLine: number, closeKind: "closeBrace" | "closeBracket"): CommentToken[] => {
    const start = pos;
    let i = pos;
    let lastEndLine = openLine;
    let sawLineComment = false;

    while (i < tokens.length) {
      const tok = tokens[i];
      if (!isComment(tok) || tok.startLine !== openLine) {
        break;
      }
      lastEndLine = tok.endLine;
      if (tok.kind === "line") {
        sawLineComment = true;
        i += 1;
        break;
      }
      i += 1;
    }

    if (i === start) {
      return [];
    }

    if (sawLineComment) {
      pos = i;
      return tokens.slice(start, i) as CommentToken[];
    }

    const nextNonComment = peekNextNonComment(i);
    if (!nextNonComment || nextNonComment.kind === closeKind || nextNonComment.startLine > lastEndLine) {
      pos = i;
      return tokens.slice(start, i) as CommentToken[];
    }

    return [];
  };

  const collectPostCommaComments = (commaLine: number, closeKind: "closeBrace" | "closeBracket"): CommentToken[] => {
    const start = pos;
    let i = pos;
    let lastEndLine = commaLine;
    let sawLineComment = false;

    while (i < tokens.length) {
      const tok = tokens[i];
      if (!isComment(tok) || tok.startLine !== lastEndLine) {
        break;
      }
      lastEndLine = tok.endLine;
      if (tok.kind === "line") {
        sawLineComment = true;
        i += 1;
        break;
      }
      i += 1;
    }

    if (i === start) {
      return [];
    }

    if (sawLineComment) {
      pos = i;
      return tokens.slice(start, i) as CommentToken[];
    }

    const nextNonComment = peekNextNonComment(i);
    if (!nextNonComment || nextNonComment.kind === closeKind || nextNonComment.startLine > lastEndLine) {
      pos = i;
      return tokens.slice(start, i) as CommentToken[];
    }

    return [];
  };

  const parseObject = (): JsoncObjectNode => {
    const openTok = tokens[pos] as SyntaxToken;
    pos += 1;
    const openComments = collectOpenComments(openTok.endLine, "closeBrace");
    const properties: JsoncProperty[] = [];
    const innerComments: CommentToken[] = [];
    let hasTrailingComma = false;

    while (true) {
      const leadingComments = collectComments();
      const next = peek();
      if (!next || isComment(next)) {
        throw new Error('Invalid JSON: unexpected end of input, expected "}".');
      }

      if (next.kind === "closeBrace") {
        innerComments.push(...leadingComments);
        pos += 1;
        return {
          kind: "object",
          properties,
          openComments,
          innerComments,
          hasTrailingComma,
          startLine: openTok.startLine,
          endLine: next.endLine,
        };
      }

      if (next.kind !== "string") {
        throw new Error(`Invalid JSON: expected string key in object, got "${next.raw}".`);
      }

      const keyTok = next;
      pos += 1;

      const beforeColonComments = collectComments();
      const colonTok = peek();
      if (!colonTok || isComment(colonTok) || colonTok.kind !== "colon") {
        throw new Error('Invalid JSON: expected ":" after property key.');
      }
      pos += 1;

      const afterColonComments = collectComments();
      const value = parseValue();
      const preCommaComments = collectComments();
      const sep = peek();

      if (!sep || isComment(sep)) {
        throw new Error('Invalid JSON: unexpected end of input, expected "," or "}".');
      }

      const prop: JsoncProperty = {
        key: keyTok.decoded ?? "",
        rawKey: keyTok.raw,
        leadingComments,
        beforeColonComments,
        afterColonComments,
        value,
        trailingComments: [],
      };

      if (sep.kind === "comma") {
        pos += 1;
        prop.trailingComments.push(...preCommaComments);
        prop.trailingComments.push(...collectPostCommaComments(sep.endLine, "closeBrace"));
        properties.push(prop);

        const afterComma = peekNextNonComment(pos);
        if (!afterComma) {
          throw new Error('Invalid JSON: unexpected end of input, expected "}".');
        }
        if (afterComma.kind === "closeBrace") {
          hasTrailingComma = true;
        }
        continue;
      }

      if (sep.kind === "closeBrace") {
        for (const comment of preCommaComments) {
          if (comment.startLine === value.endLine) {
            prop.trailingComments.push(comment);
          } else {
            innerComments.push(comment);
          }
        }
        properties.push(prop);
        pos += 1;
        return {
          kind: "object",
          properties,
          openComments,
          innerComments,
          hasTrailingComma,
          startLine: openTok.startLine,
          endLine: sep.endLine,
        };
      }

      throw new Error(`Invalid JSON: expected "," or "}" in object, got "${sep.raw}".`);
    }
  };

  const parseArray = (): JsoncArrayNode => {
    const openTok = tokens[pos] as SyntaxToken;
    pos += 1;
    const openComments = collectOpenComments(openTok.endLine, "closeBracket");
    const elements: JsoncArrayElement[] = [];
    const innerComments: CommentToken[] = [];
    let hasTrailingComma = false;

    while (true) {
      const leadingComments = collectComments();
      const next = peek();
      if (!next || isComment(next)) {
        throw new Error('Invalid JSON: unexpected end of input, expected "]".');
      }

      if (next.kind === "closeBracket") {
        innerComments.push(...leadingComments);
        pos += 1;
        return {
          kind: "array",
          elements,
          openComments,
          innerComments,
          hasTrailingComma,
          startLine: openTok.startLine,
          endLine: next.endLine,
        };
      }

      const value = parseValue();
      const preCommaComments = collectComments();
      const sep = peek();

      if (!sep || isComment(sep)) {
        throw new Error('Invalid JSON: unexpected end of input, expected "," or "]".');
      }

      const element: JsoncArrayElement = {
        leadingComments,
        value,
        trailingComments: [],
      };

      if (sep.kind === "comma") {
        pos += 1;
        element.trailingComments.push(...preCommaComments);
        element.trailingComments.push(...collectPostCommaComments(sep.endLine, "closeBracket"));
        elements.push(element);

        const afterComma = peekNextNonComment(pos);
        if (!afterComma) {
          throw new Error('Invalid JSON: unexpected end of input, expected "]".');
        }
        if (afterComma.kind === "closeBracket") {
          hasTrailingComma = true;
        }
        continue;
      }

      if (sep.kind === "closeBracket") {
        for (const comment of preCommaComments) {
          if (comment.startLine === value.endLine) {
            element.trailingComments.push(comment);
          } else {
            innerComments.push(comment);
          }
        }
        elements.push(element);
        pos += 1;
        return {
          kind: "array",
          elements,
          openComments,
          innerComments,
          hasTrailingComma,
          startLine: openTok.startLine,
          endLine: sep.endLine,
        };
      }

      throw new Error(`Invalid JSON: expected "," or "]" in array, got "${sep.raw}".`);
    }
  };

  const parseValue = (): JsoncValue => {
    const tok = peek();
    if (!tok || isComment(tok)) {
      throw new Error("Invalid JSON: unexpected end of input, expected value.");
    }

    switch (tok.kind) {
      case "openBrace":
        return parseObject();
      case "openBracket":
        return parseArray();
      case "string":
      case "number":
      case "true":
      case "false":
      case "null":
        pos += 1;
        return {
          kind: "primitive",
          raw: tok.raw,
          startLine: tok.startLine,
          endLine: tok.endLine,
        };
      default:
        throw new Error(`Invalid JSON: unexpected token "${tok.raw}".`);
    }
  };

  const leadingComments = collectComments();
  if (pos >= tokens.length) {
    throw new Error("Invalid JSON: input contains no JSON value.");
  }

  const root = parseValue();
  const trailingComments = collectComments();

  if (pos < tokens.length) {
    const extra = tokens[pos];
    throw new Error(`Invalid JSON: unexpected trailing content "${extra.raw}".`);
  }

  return { leadingComments, root, trailingComments };
}

function sortCst(node: JsoncValue, dir: 1 | -1, priority: Map<string, number>, depth: number): void {
  if (depth === 0) return;
  if (node.kind === "object") {
    for (const prop of node.properties) {
      sortCst(prop.value, dir, priority, depth - 1);
    }
    node.properties.sort(
      (a, b) =>
        (priority.get(a.key) ?? Infinity) - (priority.get(b.key) ?? Infinity) ||
        (a.key < b.key ? -1 : a.key > b.key ? 1 : 0) * dir,
    );
  } else if (node.kind === "array") {
    for (const el of node.elements) {
      sortCst(el.value, dir, priority, depth);
    }
  }
}

function formatCommentText(comment: CommentToken, currentIndent: string): string {
  if (comment.kind === "line" || !comment.raw.includes("\n")) {
    return comment.raw;
  }
  const lines = comment.raw.split("\n");
  return lines
    .map((line, idx) => {
      if (idx === 0) {
        return line;
      }
      let stripCount = 0;
      while (
        stripCount < comment.startCol &&
        stripCount < line.length &&
        (line[stripCount] === " " || line[stripCount] === "\t")
      ) {
        stripCount += 1;
      }
      const stripped = line.slice(stripCount);
      return stripped === "" ? "" : `${currentIndent}${stripped}`;
    })
    .join("\n");
}

function appendInlineComments(
  base: string,
  comments: CommentToken[],
  currentIndent: string,
  continuationIndent: string,
): { text: string; endsWithLineComment: boolean } {
  let out = base;
  let endsWithLineComment = false;

  for (const comment of comments) {
    const formatted = formatCommentText(comment, endsWithLineComment ? continuationIndent : currentIndent);
    if (endsWithLineComment) {
      out += `\n${continuationIndent}${formatted}`;
    } else {
      out += ` ${formatted}`;
    }
    endsWithLineComment = comment.kind === "line";
  }

  return { text: out, endsWithLineComment };
}

function formatMinified(node: JsoncValue): string {
  if (node.kind === "primitive") {
    return node.raw;
  }
  if (node.kind === "array") {
    return `[${node.elements.map((el) => formatMinified(el.value)).join(",")}]`;
  }
  return `{${node.properties.map((prop) => `${prop.rawKey}:${formatMinified(prop.value)}`).join(",")}}`;
}

function formatPretty(node: JsoncValue, depth: number, unit: string): string {
  if (node.kind === "primitive") {
    return node.raw;
  }

  const indent = unit.repeat(depth);
  const childIndent = unit.repeat(depth + 1);

  if (node.kind === "array") {
    if (node.elements.length === 0 && node.openComments.length === 0 && node.innerComments.length === 0) {
      return "[]";
    }

    const lines: string[] = [];
    lines.push(appendInlineComments("[", node.openComments, indent, childIndent).text);

    for (let i = 0; i < node.elements.length; i += 1) {
      const el = node.elements[i];
      for (const comment of el.leadingComments) {
        lines.push(`${childIndent}${formatCommentText(comment, childIndent)}`);
      }
      const needsComma = i < node.elements.length - 1 || node.hasTrailingComma;
      const valText = formatPretty(el.value, depth + 1, unit);
      const itemBase = `${childIndent}${valText}${needsComma ? "," : ""}`;
      lines.push(appendInlineComments(itemBase, el.trailingComments, childIndent, childIndent).text);
    }

    for (const comment of node.innerComments) {
      lines.push(`${childIndent}${formatCommentText(comment, childIndent)}`);
    }

    lines.push(`${indent}]`);
    return lines.join("\n");
  }

  if (node.properties.length === 0 && node.openComments.length === 0 && node.innerComments.length === 0) {
    return "{}";
  }

  const lines: string[] = [];
  lines.push(appendInlineComments("{", node.openComments, indent, childIndent).text);

  for (let i = 0; i < node.properties.length; i += 1) {
    const prop = node.properties[i];
    for (const comment of prop.leadingComments) {
      lines.push(`${childIndent}${formatCommentText(comment, childIndent)}`);
    }

    let line = `${childIndent}${prop.rawKey}`;
    let afterColonNewline = false;

    if (prop.beforeColonComments.length > 0) {
      const res = appendInlineComments(line, prop.beforeColonComments, childIndent, childIndent);
      line = res.text;
      if (res.endsWithLineComment) {
        line += `\n${childIndent}:`;
      } else {
        line += ":";
      }
    } else {
      line += ":";
    }

    if (prop.afterColonComments.length > 0) {
      const res = appendInlineComments(line, prop.afterColonComments, childIndent, childIndent);
      line = res.text;
      afterColonNewline = res.endsWithLineComment;
    }

    const valText = formatPretty(prop.value, afterColonNewline ? depth + 2 : depth + 1, unit);
    const needsComma = i < node.properties.length - 1 || node.hasTrailingComma;

    if (afterColonNewline) {
      line += `\n${unit.repeat(depth + 2)}${valText}${needsComma ? "," : ""}`;
    } else {
      line += ` ${valText}${needsComma ? "," : ""}`;
    }

    lines.push(appendInlineComments(line, prop.trailingComments, childIndent, childIndent).text);
  }

  for (const comment of node.innerComments) {
    lines.push(`${childIndent}${formatCommentText(comment, childIndent)}`);
  }

  lines.push(`${indent}}`);
  return lines.join("\n");
}

function formatDocument(doc: JsoncDocument, indent: JsonSortIndent): string {
  if (indent === "minify") {
    return formatMinified(doc.root);
  }

  const unit = indent === "4" ? "    " : "  ";
  const parts: string[] = [];

  for (const comment of doc.leadingComments) {
    parts.push(formatCommentText(comment, ""));
  }

  let rootText = formatPretty(doc.root, 0, unit);
  let startIdx = 0;

  if (doc.trailingComments.length > 0 && doc.trailingComments[0].startLine === doc.root.endLine) {
    rootText = `${rootText} ${formatCommentText(doc.trailingComments[0], "")}`;
    startIdx = 1;
  }

  parts.push(rootText);

  for (let i = startIdx; i < doc.trailingComments.length; i += 1) {
    parts.push(formatCommentText(doc.trailingComments[i], ""));
  }

  return parts.join("\n");
}

export function sortJsoncKeys(
  input: string,
  direction: "ascending" | "descending",
  indent: JsonSortIndent = "2",
  priority: string[] = [],
  depth = Infinity,
): string {
  if (input.trim() === "") {
    throw new Error("Invalid JSON: input is empty.");
  }

  const tokens = tokenizeJsonc(input);
  const doc = parseJsoncDocument(tokens);
  const dir = direction === "descending" ? -1 : 1;
  if (depth < 1) throw new Error("Depth must be at least one.");
  sortCst(doc.root, dir, new Map(priority.map((key, i) => [key, i])), depth);
  return formatDocument(doc, indent);
}
