// Render only formatting we generate. Never give a Markdown
// renderer an original destination, image, HTML element or note path.
export function literal(text: string) {
  return text
    .replace(/[\r\n]/g, " ")
    .replace(/[\\`*_{}[\]#!|~&:+-]/g, "\\$&")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

const inline =
  /!?\[\[([^[\]\n]+)\]\]|!?\[([^[\]\n]*)\]\((?:[^()\\\n]|\\.|\([^()\n]*\))*\)|`([^`\n]+)`|(\*\*|__|==|~~)(?=\S)([^\n]+?)(?<!\s)\4|\*(?=\S)([^*\n]+)(?<!\s)\*|(?<!\w)_(?=\S)([^_\n]+)(?<!\s)_(?!\w)/gu;

export function descriptionView(source: string, depth = 0) {
  let plain = "",
    markdown = "",
    position = 0;
  function append(text: string) {
    plain += text;
    markdown += literal(text);
  }
  for (const match of source.matchAll(inline)) {
    append(source.slice(position, match.index));
    const [raw, wiki, link, code, marker, strong, star, underscore] = match;
    position = match.index + raw.length;
    let label: string;
    let formatted: string;
    if (code !== undefined) {
      label = code;
      formatted = /[[<>]/.test(code) ? literal(code) : "`" + code + "`";
    } else {
      const [target, alias] = wiki?.split("|") ?? [];
      const text =
        alias ||
        target?.split("/").at(-1) ||
        link ||
        strong ||
        star ||
        underscore ||
        (raw.startsWith("!") ? "Image" : "Link");
      const nested =
        depth < 2 && /[*_[`~=]/.test(text)
          ? descriptionView(text, depth + 1)
          : { plain: text, markdown: literal(text) };
      label = nested.plain;
      const style = star || underscore ? "*" : marker === "~~" ? "~~" : "**";
      formatted =
        nested.markdown.startsWith(style) && nested.markdown.endsWith(style)
          ? nested.markdown
          : style + nested.markdown + style;
    }
    plain += label;
    markdown += formatted;
  }
  append(source.slice(position));
  return { plain, markdown };
}
