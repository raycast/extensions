import { ExecutionResult, joinLines, splitLinesPreserveEmpty } from "../types";

export const SUPPORTED_TEMPLATE_VARIABLES = [
  "line",
  "n",
  "index",
  "index0",
  "count",
  "trimmed",
  "upper",
  "lower",
] as const;

export type TemplateVariable = (typeof SUPPORTED_TEMPLATE_VARIABLES)[number];

const SUPPORTED_SET: ReadonlySet<string> = new Set(SUPPORTED_TEMPLATE_VARIABLES);
const TOKEN_REGEX = /\{\{([^}]*)\}\}/g;

type TemplateToken = { type: "literal"; text: string } | { type: "var"; name: TemplateVariable };

export function parseTemplate(template: string): TemplateToken[] {
  if (!template) {
    throw new Error("Template cannot be empty.");
  }

  const tokens: TemplateToken[] = [];
  let lastIndex = 0;
  TOKEN_REGEX.lastIndex = 0;

  let match: RegExpExecArray | null;
  while ((match = TOKEN_REGEX.exec(template)) !== null) {
    if (match.index > lastIndex) {
      tokens.push({ type: "literal", text: template.slice(lastIndex, match.index) });
    }

    const name = match[1].trim();
    const position = match.index + 1;
    if (!name) {
      throw new Error(`Empty template variable at position ${position}.`);
    }
    if (!SUPPORTED_SET.has(name)) {
      throw new Error(`Unknown template variable "{{${name}}}" at position ${position}.`);
    }

    tokens.push({ type: "var", name: name as TemplateVariable });
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < template.length) {
    tokens.push({ type: "literal", text: template.slice(lastIndex) });
  }

  return tokens;
}

export function applyTemplate(input: string, template: string): ExecutionResult {
  const tokens = parseTemplate(template);
  const lines = splitLinesPreserveEmpty(input);
  const countStr = String(lines.length);

  const outputLines = lines.map((line, idx) => {
    const oneBased = String(idx + 1);
    const zeroBased = String(idx);
    let rendered = "";

    for (const token of tokens) {
      if (token.type === "literal") {
        rendered += token.text;
        continue;
      }
      switch (token.name) {
        case "line":
          rendered += line;
          break;
        case "n":
        case "index":
          rendered += oneBased;
          break;
        case "index0":
          rendered += zeroBased;
          break;
        case "count":
          rendered += countStr;
          break;
        case "trimmed":
          rendered += line.trim();
          break;
        case "upper":
          rendered += line.toUpperCase();
          break;
        case "lower":
          rendered += line.toLowerCase();
          break;
      }
    }

    return rendered;
  });

  return {
    output: joinLines(outputLines),
    message: `Applied template to ${lines.length} line${lines.length === 1 ? "" : "s"}`,
  };
}
