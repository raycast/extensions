import type { SearchScope } from "../types";

export function switchScope(input: string, scope: SearchScope, spaces = true) {
  return { input: parseQuery(input, scope, spaces).text, scope };
}

export function parseQuery(
  input: string,
  selected: SearchScope,
  spaces = true,
) {
  // 中文输入法下斜杠键也可能产生顿号或全角斜杠。
  const match = input.trim().match(/^[/／、]([tbhs])(?:\s+|$)/i);
  const prefix =
    match && (spaces || match[1].toLowerCase() !== "s")
      ? ({ t: "tab", b: "bookmark", h: "history", s: "space" } as const)[
          match[1].toLowerCase() as "t" | "b" | "h" | "s"
        ]
      : undefined;
  return {
    scope: prefix ?? selected,
    text: (match && prefix
      ? input.trim().slice(match[0].length)
      : input
    ).trim(),
  };
}
