/**
 * A small JSON-with-comments parser for grove.json. It accepts `//` and block comments and
 * trailing commas, and it keeps the offset of every value and property name. Errors carry the
 * offset where they happened, so messages can name a line and column.
 */

export type JsonNode =
  | { type: "object"; offset: number; members: JsonMember[] }
  | { type: "array"; offset: number; items: JsonNode[] }
  | { type: "string"; offset: number; value: string }
  | { type: "number"; offset: number; value: number }
  | { type: "boolean"; offset: number; value: boolean }
  | { type: "null"; offset: number };

export interface JsonMember {
  key: string;
  keyOffset: number;
  value: JsonNode;
}

export class JsoncError extends Error {
  constructor(
    message: string,
    readonly offset: number,
  ) {
    super(message);
    this.name = "JsoncError";
  }
}

/** 1-based line and column of a character offset. */
export function lineColumn(text: string, offset: number): { line: number; column: number } {
  let line = 1;
  let lineStart = 0;
  const end = Math.min(offset, text.length);
  for (let i = 0; i < end; i++) {
    if (text.charCodeAt(i) === 10) {
      line++;
      lineStart = i + 1;
    }
  }
  return { line, column: end - lineStart + 1 };
}

/** Parses JSON with comments and trailing commas. Throws {@link JsoncError}. */
export function parseJsonc(text: string): JsonNode {
  return new Parser(text).parseDocument();
}

const NUMBER = /-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/y;

class Parser {
  private pos = 0;

  constructor(private readonly s: string) {
    // A UTF-8 byte order mark is not part of the document.
    if (s.charCodeAt(0) === 0xfeff) {
      this.pos = 1;
    }
  }

  parseDocument(): JsonNode {
    this.skip();
    if (this.pos >= this.s.length) {
      throw new JsoncError("The file has no JSON value.", this.pos);
    }
    const value = this.value();
    this.skip();
    if (this.pos < this.s.length) {
      throw this.unexpected("after the end of the JSON value");
    }
    return value;
  }

  private value(): JsonNode {
    const c = this.s[this.pos];
    if (c === "{") return this.object();
    if (c === "[") return this.array();
    if (c === '"') {
      const offset = this.pos;
      return { type: "string", offset, value: this.string() };
    }
    if (c === "-" || (c >= "0" && c <= "9")) return this.number();
    if (this.s.startsWith("true", this.pos))
      return this.literal("true", { type: "boolean", offset: this.pos, value: true });
    if (this.s.startsWith("false", this.pos))
      return this.literal("false", { type: "boolean", offset: this.pos, value: false });
    if (this.s.startsWith("null", this.pos)) return this.literal("null", { type: "null", offset: this.pos });
    throw this.unexpected("where a value was expected");
  }

  private object(): JsonNode {
    const offset = this.pos++;
    const members: JsonMember[] = [];
    this.skip();
    if (this.s[this.pos] === "}") {
      this.pos++;
      return { type: "object", offset, members };
    }
    for (;;) {
      if (this.s[this.pos] !== '"') {
        throw this.unexpected("where a property name in double quotes was expected");
      }
      const keyOffset = this.pos;
      const key = this.string();
      this.skip();
      if (this.s[this.pos] !== ":") {
        throw this.unexpected("where ':' was expected after the property name");
      }
      this.pos++;
      this.skip();
      members.push({ key, keyOffset, value: this.value() });
      this.skip();
      if (this.s[this.pos] === ",") {
        this.pos++;
        this.skip();
        if (this.s[this.pos] === "}") {
          this.pos++;
          return { type: "object", offset, members };
        }
        continue;
      }
      if (this.s[this.pos] === "}") {
        this.pos++;
        return { type: "object", offset, members };
      }
      throw this.unexpected("where ',' or '}' was expected after a property value");
    }
  }

  private array(): JsonNode {
    const offset = this.pos++;
    const items: JsonNode[] = [];
    this.skip();
    if (this.s[this.pos] === "]") {
      this.pos++;
      return { type: "array", offset, items };
    }
    for (;;) {
      items.push(this.value());
      this.skip();
      if (this.s[this.pos] === ",") {
        this.pos++;
        this.skip();
        if (this.s[this.pos] === "]") {
          this.pos++;
          return { type: "array", offset, items };
        }
        continue;
      }
      if (this.s[this.pos] === "]") {
        this.pos++;
        return { type: "array", offset, items };
      }
      throw this.unexpected("where ',' or ']' was expected after a list item");
    }
  }

  private string(): string {
    const start = this.pos++;
    let out = "";
    for (;;) {
      if (this.pos >= this.s.length) {
        throw new JsoncError("This string is never closed.", start);
      }
      const c = this.s[this.pos];
      const code = c.charCodeAt(0);
      if (c === '"') {
        this.pos++;
        return out;
      }
      if (code < 0x20) {
        throw new JsoncError(
          code === 10 ? "This string is never closed on its line." : "Control character in a string.",
          this.pos,
        );
      }
      if (c !== "\\") {
        out += c;
        this.pos++;
        continue;
      }
      const e = this.s[this.pos + 1];
      const escapes: Record<string, string> = {
        '"': '"',
        "\\": "\\",
        "/": "/",
        b: "\b",
        f: "\f",
        n: "\n",
        r: "\r",
        t: "\t",
      };
      if (e !== undefined && e in escapes) {
        out += escapes[e];
        this.pos += 2;
      } else if (e === "u" && /^[0-9a-fA-F]{4}$/.test(this.s.slice(this.pos + 2, this.pos + 6))) {
        out += String.fromCharCode(parseInt(this.s.slice(this.pos + 2, this.pos + 6), 16));
        this.pos += 6;
      } else {
        throw new JsoncError(`Invalid escape "\\${e ?? ""}" in a string. Write a backslash as "\\\\".`, this.pos);
      }
    }
  }

  private number(): JsonNode {
    const offset = this.pos;
    NUMBER.lastIndex = this.pos;
    const m = NUMBER.exec(this.s);
    if (!m) {
      throw this.unexpected("where a number was expected");
    }
    this.pos += m[0].length;
    return { type: "number", offset, value: Number(m[0]) };
  }

  private literal(word: string, node: JsonNode): JsonNode {
    this.pos += word.length;
    return node;
  }

  /** Skips whitespace and comments. */
  private skip(): void {
    for (;;) {
      const c = this.s[this.pos];
      if (c === " " || c === "\t" || c === "\n" || c === "\r") {
        this.pos++;
      } else if (c === "/" && this.s[this.pos + 1] === "/") {
        const end = this.s.indexOf("\n", this.pos);
        this.pos = end < 0 ? this.s.length : end + 1;
      } else if (c === "/" && this.s[this.pos + 1] === "*") {
        const end = this.s.indexOf("*/", this.pos + 2);
        if (end < 0) {
          throw new JsoncError("This comment is never closed.", this.pos);
        }
        this.pos = end + 2;
      } else {
        return;
      }
    }
  }

  private unexpected(where: string): JsoncError {
    if (this.pos >= this.s.length) {
      return new JsoncError(`The file ends ${where}.`, this.pos);
    }
    return new JsoncError(`Unexpected ${describe(this.s[this.pos])} ${where}.`, this.pos);
  }
}

function describe(c: string): string {
  return c === '"' ? "'\"'" : `'${c}'`;
}
