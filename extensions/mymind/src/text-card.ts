import type { MyMindObject } from "./types";

function prose(node: unknown): string {
  if (!node || typeof node !== "object") return "";
  if ("text" in node && typeof node.text === "string") return node.text;
  if ("type" in node && node.type === "hardBreak") return "\n";
  if (!("content" in node) || !Array.isArray(node.content)) return "";
  return node.content.map(prose).join("type" in node && node.type === "doc" ? "\n" : "");
}

export function getQuotation(item: MyMindObject) {
  const entity = item.mainEntity;
  const types = entity?.["@type"];
  if (!entity || !(Array.isArray(types) ? types.includes("Quotation") : types === "Quotation")) return;
  const { content, author } = entity;
  if (!content || typeof content !== "object" || !("body" in content)) return;
  const body = (typeof content.body === "string" ? content.body : prose(content.body)).trim();
  if (!body) return;
  const name =
    author && typeof author === "object" && "name" in author && typeof author.name === "string"
      ? author.name
      : item.title;
  return { body, name };
}

function escapeXml(text: string) {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

// Measure approximate glyph widths in ems so wide letters wrap earlier.
function wrap(text: string, width: number, limit: number) {
  const lines: string[] = [];
  outer: for (const paragraph of text.split(/\n+/)) {
    let line = "";
    let size = 0;
    for (const char of paragraph.trim().replace(/\s+/g, " ")) {
      const advance = /[ilI.,'’! :;]/.test(char)
        ? 0.28
        : /[mwMW@]|[^\u0020-\u02ff]/.test(char)
          ? 0.95
          : /[A-Z]/.test(char)
            ? 0.7
            : 0.53;
      if (size + advance > width) {
        const space = line.lastIndexOf(" ");
        const split = space > 0 && char !== " " ? space : line.length;
        lines.push(line.slice(0, split));
        line = line.slice(split).trim();
        size = line.length * 0.58;
      }
      if (!line && char === " ") continue;
      line += char;
      size += advance;
      if (lines.length > limit) break outer;
    }
    if (line) lines.push(line);
    if (lines.length > limit) break;
  }
  if (lines.length > limit) {
    lines.length = limit;
    const last = lines[limit - 1];
    lines[limit - 1] = (last.length > 19 ? last.replace(/\s+\S*$/, "") : last) + "…";
  }
  return lines;
}

export function textCard(body: string, quote: boolean) {
  const text = quote
    ? body.trim()
    : body
        .trim()
        .replace(/^#{1,6}\s+/gm, "")
        .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
        .replaceAll("**", "");
  if (!text) return;
  const lines = wrap(text, quote ? 11.6 : 12.6, quote ? 5 : 6);
  const start = quote ? 128 - (lines.length - 1) * 14 : 42;
  const content = lines
    .map((line, i) => `<text x="${quote ? 160 : 24}" y="${start + i * (quote ? 28 : 32)}">${escapeXml(line)}</text>`)
    .join("");
  const marks = quote
    ? '<g fill="#75839b" font-family="Georgia, serif" font-size="38" text-anchor="middle"><text x="160" y="46">“</text><text x="160" y="232">”</text></g>'
    : "";
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480" viewBox="0 0 320 240"><rect width="320" height="240" fill="white"/>${marks}<g fill="${quote ? "#292f39" : "#101010"}" font-family="${quote ? "Georgia, serif" : "Helvetica Neue, sans-serif"}" font-size="${quote ? 24 : 21}" text-anchor="${quote ? "middle" : "start"}">${content}</g></svg>`;
  return "data:image/svg+xml," + encodeURIComponent(svg);
}
