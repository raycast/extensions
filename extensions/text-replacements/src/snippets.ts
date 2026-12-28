export type Snippet = {
  name: string;
  keyword: string;
  text: string;
  skipReason?: string;
};

// Raycast placeholders use specific names followed by a closing brace, modifier, or parameter.
const dynamicPlaceholder =
  /\{\s*(?:argument|browser-tab|calculator|clipboard|cursor|date|datetime|day|selection|snippet|time|uuid)(?=\s*[}|]|\s+[\w-]+\s*=)[^}]*\}/i;
const unsupportedCharacter = /(?![\t\n\r])[\p{Cc}\p{Cs}\uFFFE\uFFFF]/u;

function readSnippet(value: unknown, index: number): Snippet {
  const row = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  const name = typeof row.name === "string" ? row.name.trim() : "";
  const keyword = typeof row.keyword === "string" ? row.keyword : "";
  const text = typeof row.text === "string" ? row.text : "";
  const snippet: Snippet = { name: name || `Snippet ${index + 1}`, keyword, text };

  if (!name) snippet.skipReason = "Missing name";
  else if (!keyword.trim()) snippet.skipReason = "Missing keyword";
  else if (/\s/.test(keyword)) snippet.skipReason = "Whitespace in keyword";
  else if (!text.trim()) snippet.skipReason = "Missing text";
  else if (unsupportedCharacter.test(keyword) || unsupportedCharacter.test(text))
    snippet.skipReason = "Unsupported characters";
  else if (dynamicPlaceholder.test(text)) snippet.skipReason = "Dynamic placeholder";

  return snippet;
}

export function parseSnippets(source: string): Snippet[] {
  let rows: unknown;
  try {
    rows = JSON.parse(source.replace(/^\uFEFF/, ""));
  } catch {
    throw new Error("The file is not valid JSON. Choose a file from Raycast’s Export Snippets command.");
  }
  if (!Array.isArray(rows)) throw new Error("The file must contain an array of Raycast snippets.");

  const snippets = rows.map(readSnippet);
  const firstByKeyword = new Map<string, Snippet>();
  for (const snippet of snippets) {
    if (!snippet.keyword) continue;
    const first = firstByKeyword.get(snippet.keyword);
    if (!first) {
      firstByKeyword.set(snippet.keyword, snippet);
    } else if (first.text !== snippet.text) {
      first.skipReason = "Conflict in Export";
      snippet.skipReason ??= first.skipReason;
    } else {
      snippet.skipReason ??= "Duplicate in Export";
    }
  }
  return snippets;
}
