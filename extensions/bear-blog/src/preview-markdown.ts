import { parser } from "@lezer/markdown";

// Bear resolves relative links against the published post. Raycast otherwise resolves them as local assets.
export function previewMarkdown(source: string, postUrl: string) {
  const pieces: string[] = [];
  let offset = 0;
  parser.parse(source).iterate({
    enter(node) {
      if (node.name !== "URL" || node.node.parent?.name === "Autolink") return;
      const target = source.slice(node.from, node.to).replace(/^<|>$/g, "");
      if (/^[a-z][a-z\d+.-]*:/i.test(target) || target.startsWith("#")) return;
      const resolved = URL.parse(
        target.replace(/\\([!-/:-@\x5b-\x60{-~])/g, "$1"),
        postUrl,
      );
      if (!resolved) return;
      pieces.push(source.slice(offset, node.from), "<" + resolved.href + ">");
      offset = node.to;
    },
  });
  return pieces.join("") + source.slice(offset);
}
