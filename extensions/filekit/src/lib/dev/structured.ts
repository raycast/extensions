import YAML from "yaml";

/** A leading byte order mark (built from a string so formatters keep it visible). */
const LEADING_BOM = new RegExp("^\\uFEFF");

export interface ValidationIssue {
  message: string;
  line?: number;
  column?: number;
}

export type Validation = { ok: true } | { ok: false; issues: ValidationIssue[] };

/** Line and column (1-based) of a character offset. */
export function lineColumn(text: string, offset: number): { line: number; column: number } {
  const before = text.slice(0, Math.max(0, offset));
  const lines = before.split("\n");
  return { line: lines.length, column: lines[lines.length - 1].length + 1 };
}

/**
 * Finds where JSON breaks. Node's JSON.parse no longer reports a position, so this walks the text
 * with a small recursive-descent checker. Returns the offset and a message, or undefined if valid.
 */
export function locateJsonError(text: string): { offset: number; message: string } | undefined {
  let i = 0;
  const fail = (message: string): never => {
    throw { offset: i, message };
  };
  const ws = () => {
    while (i < text.length && " \t\n\r".includes(text[i])) i += 1;
  };
  const value = (): void => {
    ws();
    const c = text[i];
    if (c === "{") {
      i += 1;
      ws();
      if (text[i] === "}") {
        i += 1;
        return;
      }
      for (;;) {
        ws();
        if (text[i] !== '"') fail("Expected a property name in double quotes");
        string();
        ws();
        if (text[i] !== ":") fail("Expected “:” after the property name");
        i += 1;
        value();
        ws();
        if (text[i] === ",") {
          i += 1;
          continue;
        }
        if (text[i] === "}") {
          i += 1;
          return;
        }
        fail("Expected “,” or “}”");
      }
    }
    if (c === "[") {
      i += 1;
      ws();
      if (text[i] === "]") {
        i += 1;
        return;
      }
      for (;;) {
        value();
        ws();
        if (text[i] === ",") {
          i += 1;
          continue;
        }
        if (text[i] === "]") {
          i += 1;
          return;
        }
        fail("Expected “,” or “]”");
      }
    }
    if (c === '"') return string();
    const lit = /^(true|false|null|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?)/.exec(text.slice(i, i + 400));
    if (lit) {
      i += lit[0].length;
      return;
    }
    fail(i >= text.length ? "Unexpected end of JSON" : `Unexpected “${c}”`);
  };
  const string = () => {
    i += 1;
    while (i < text.length) {
      const c = text[i];
      if (c === "\\") {
        i += 2;
        continue;
      }
      if (c === '"') {
        i += 1;
        return;
      }
      if (c === "\n") fail("Unterminated string");
      i += 1;
    }
    fail("Unterminated string");
  };
  try {
    value();
    ws();
    if (i < text.length) fail("Unexpected text after the JSON value");
    return undefined;
  } catch (e) {
    return e as { offset: number; message: string };
  }
}

function jsonIssue(text: string, error: unknown): ValidationIssue {
  const located = locateJsonError(text.replace(/^\uFEFF/, ""));
  if (located) return { message: located.message, ...lineColumn(text, located.offset) };
  const message = error instanceof Error ? error.message : String(error);
  const lc = /line (\d+) column (\d+)/.exec(message);
  if (lc)
    return { message: message.replace(/\s*\(line \d+ column \d+\)/, ""), line: Number(lc[1]), column: Number(lc[2]) };
  const pos = /position (\d+)/.exec(message);
  if (pos) return { message, ...lineColumn(text, Number(pos[1])) };
  if (/Unexpected end of JSON input/.test(message)) return { message, ...lineColumn(text, text.length) };
  return { message };
}

export function validateJson(text: string): Validation {
  try {
    JSON.parse(text.replace(LEADING_BOM, ""));
    return { ok: true };
  } catch (error) {
    return { ok: false, issues: [jsonIssue(text, error)] };
  }
}

export function formatJson(text: string, indent: number | "tab" = 2): string {
  return `${JSON.stringify(JSON.parse(text.replace(LEADING_BOM, "")), null, indent === "tab" ? "\t" : indent)}\n`;
}

export function minifyJson(text: string): string {
  return JSON.stringify(JSON.parse(text.replace(LEADING_BOM, "")));
}

/** Sorts object keys recursively (arrays keep their order). */
export function sortJsonKeys(text: string, indent = 2): string {
  const sort = (v: unknown): unknown =>
    Array.isArray(v)
      ? v.map(sort)
      : v && typeof v === "object"
        ? Object.fromEntries(
            Object.keys(v as object)
              .sort()
              .map((k) => [k, sort((v as Record<string, unknown>)[k])]),
          )
        : v;
  return `${JSON.stringify(sort(JSON.parse(text.replace(LEADING_BOM, ""))), null, indent)}\n`;
}

export function validateYaml(text: string): Validation {
  const docs = YAML.parseAllDocuments(text);
  const issues: ValidationIssue[] = [];
  for (const doc of docs) {
    for (const e of doc.errors) {
      issues.push({ message: e.message.split("\n")[0], line: e.linePos?.[0].line, column: e.linePos?.[0].col });
    }
  }
  return issues.length ? { ok: false, issues } : { ok: true };
}

export function formatYaml(text: string): string {
  const docs = YAML.parseAllDocuments(text);
  const bad = docs.find((d) => d.errors.length);
  if (bad) throw new Error(bad.errors[0].message.split("\n")[0]);
  return docs.map((d) => d.toString({ indent: 2, lineWidth: 0 })).join("---\n");
}

// ── XML ─────────────────────────────────────────────────────────────────────

type XmlToken =
  | { kind: "open" | "close" | "self"; name: string; raw: string; offset: number }
  | { kind: "text" | "comment" | "cdata" | "decl" | "doctype" | "pi"; raw: string; offset: number };

const NAME = "[A-Za-z_:][\\w.:-]*";
const TAG = new RegExp(
  `<!--[\\s\\S]*?-->|<!\\[CDATA\\[[\\s\\S]*?\\]\\]>|<\\?[\\s\\S]*?\\?>|<!DOCTYPE[^>]*(?:\\[[\\s\\S]*?\\])?\\s*>|</(${NAME})\\s*>|<(${NAME})((?:\\s+${NAME}\\s*=\\s*(?:"[^"]*"|'[^']*'))*)\\s*(/?)>`,
  "gi",
);

/** Splits XML into tokens. Throws on a "<" that doesn't start a valid tag. */
export function tokenizeXml(text: string): XmlToken[] {
  const tokens: XmlToken[] = [];
  let last = 0;
  TAG.lastIndex = 0;
  for (let m = TAG.exec(text); m; m = TAG.exec(text)) {
    if (m.index > last) tokens.push({ kind: "text", raw: text.slice(last, m.index), offset: last });
    const raw = m[0];
    if (raw.startsWith("<!--")) tokens.push({ kind: "comment", raw, offset: m.index });
    else if (raw.startsWith("<![CDATA[")) tokens.push({ kind: "cdata", raw, offset: m.index });
    else if (raw.startsWith("<?xml")) tokens.push({ kind: "decl", raw, offset: m.index });
    else if (raw.startsWith("<?")) tokens.push({ kind: "pi", raw, offset: m.index });
    else if (/^<!DOCTYPE/i.test(raw)) tokens.push({ kind: "doctype", raw, offset: m.index });
    else if (m[1]) tokens.push({ kind: "close", name: m[1], raw, offset: m.index });
    else tokens.push({ kind: m[4] ? "self" : "open", name: m[2], raw, offset: m.index });
    last = m.index + raw.length;
  }
  if (last < text.length) tokens.push({ kind: "text", raw: text.slice(last), offset: last });
  for (const t of tokens) {
    if (t.kind === "text" && t.raw.includes("<")) {
      const at = t.offset + t.raw.indexOf("<");
      throw Object.assign(new Error("Invalid markup"), { offset: at });
    }
  }
  return tokens;
}

export function validateXml(text: string): Validation {
  try {
    const stack: { name: string; offset: number }[] = [];
    let roots = 0;
    for (const t of tokenizeXml(text)) {
      if (t.kind === "open") {
        if (stack.length === 0) roots += 1;
        stack.push({ name: t.name, offset: t.offset });
      } else if (t.kind === "self") {
        if (stack.length === 0) roots += 1;
      } else if (t.kind === "close") {
        const top = stack.pop();
        if (!top) return { ok: false, issues: [{ message: `Unexpected </${t.name}>`, ...lineColumn(text, t.offset) }] };
        if (top.name !== t.name)
          return {
            ok: false,
            issues: [{ message: `Expected </${top.name}> but found </${t.name}>`, ...lineColumn(text, t.offset) }],
          };
      } else if (t.kind === "text" && stack.length === 0 && t.raw.trim()) {
        return { ok: false, issues: [{ message: "Text outside the root element", ...lineColumn(text, t.offset) }] };
      }
    }
    if (stack.length) {
      const open = stack[stack.length - 1];
      return { ok: false, issues: [{ message: `<${open.name}> is never closed`, ...lineColumn(text, open.offset) }] };
    }
    if (roots !== 1)
      return { ok: false, issues: [{ message: roots === 0 ? "No root element" : "More than one root element" }] };
    return { ok: true };
  } catch (error) {
    const offset = (error as { offset?: number }).offset;
    return {
      ok: false,
      issues: [{ message: (error as Error).message, ...(offset !== undefined ? lineColumn(text, offset) : {}) }],
    };
  }
}

/** Re-indents well-formed XML. Elements holding only text stay on one line. */
export function formatXml(text: string, indent = "  "): string {
  const check = validateXml(text);
  if (!check.ok) throw new Error(check.issues[0].message);
  const tokens = tokenizeXml(text).filter((t) => !(t.kind === "text" && !t.raw.trim()));
  const out: string[] = [];
  let depth = 0;
  for (let i = 0; i < tokens.length; i += 1) {
    const t = tokens[i];
    const pad = indent.repeat(depth);
    if (t.kind === "open") {
      const next = tokens[i + 1];
      const after = tokens[i + 2];
      if (next?.kind === "text" && after?.kind === "close") {
        out.push(`${pad}${t.raw}${next.raw.trim()}${after.raw}`);
        i += 2;
        continue;
      }
      if (next?.kind === "close") {
        out.push(`${pad}${t.raw}${next.raw}`);
        i += 1;
        continue;
      }
      out.push(`${pad}${t.raw}`);
      depth += 1;
    } else if (t.kind === "close") {
      depth -= 1;
      out.push(`${indent.repeat(depth)}${t.raw}`);
    } else {
      out.push(`${pad}${t.kind === "text" ? t.raw.trim() : t.raw}`);
    }
  }
  return `${out.join("\n")}\n`;
}

export type DataFormat = "json" | "yaml" | "xml";

export function dataFormatOf(ext: string): DataFormat | undefined {
  if (["json", "jsonc", "geojson", "webmanifest"].includes(ext)) return "json";
  if (["yaml", "yml"].includes(ext)) return "yaml";
  if (["xml", "plist", "svg", "xsd", "xsl", "rss", "atom"].includes(ext)) return "xml";
  return undefined;
}
