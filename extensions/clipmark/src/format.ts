import { preferences } from "../package.json";
import { Link, LinkingError, rawLink } from "./link";

export type Format = "raw" | "markdown" | "page" | "photoSearch";

function escapeText(text: string) {
  return text.replace(/[\\`*_[\]<>|~$]|&(?=#?\w+;)/g, "\\$&");
}

function quoteLine(line: string) {
  // Indented code would swallow the source link. Setext underlines would turn the quote into a heading.
  if (/^[ \t]/.test(line)) return `&#${line.charCodeAt(0)};${line.slice(1)}`;
  if (/^(?:-+|=+)\s*$/.test(line)) return "\\" + line;
  return line.replace(/^(#{1,6}|[-+]|\d+[.)])(?=\s|$)/, (prefix) => prefix.slice(0, -1) + "\\" + prefix.slice(-1));
}

function destination(url: string) {
  // Brackets can be part of a host in a URL such as an IPv6 address.
  const target = url.startsWith("file:") ? url.replaceAll("[", "%5B").replaceAll("]", "%5D") : url;
  return target
    .replace(/[()<>\\\s]/g, (char) => "%" + char.charCodeAt(0).toString(16).toUpperCase())
    .replace(/&(?=#?\w+;)/g, "&amp;");
}

function markdown(link: Link, settings: Preferences): string {
  const kind = link.kind === "project" ? "item" : link.kind === "mail" && link.selection ? "mailSelection" : link.kind;
  const key = `${kind}Template` as const;
  const template = settings[key]?.trim() || preferences.find((pref) => pref.name === key)?.default;
  if (typeof template !== "string" || !template)
    throw new LinkingError(`Please set a template for ${link.kind} links.`);

  const fields: Record<string, unknown> = { ...link };
  return template.replaceAll("\\n", "\n").replace(/\{(\w+)\}/g, (_, field: string, offset: number, source: string) => {
    const value = fields[field];
    if (!Object.hasOwn(fields, field) || typeof value !== "string" || field === "kind") {
      throw new LinkingError(`Unknown ${link.kind} placeholder {${field}}. Check Clipmark preferences.`);
    }
    if (["url", "highlightUrl", "relativeUrl", "searchUrl", "webUrl", "raycastUrl"].includes(field))
      return destination(value);
    const lines = value.split(/\r\n?|[\n\u2028\u2029]/).map(escapeText);
    if (field === "selection" && /(^|\n)> $/.test(source.slice(0, offset))) return lines.map(quoteLine).join("\n> ");
    return lines.join(" ");
  });
}

export function formatLinks(links: Link[], format: Format, settings: Preferences): string {
  if (format === "raw") return links.map(rawLink).join("\n");
  if (format === "page") return links.map((link) => link.url).join("\n");
  if (format === "photoSearch") {
    return links
      .map((link) => {
        if (link.kind !== "photo") throw new LinkingError("Select an item in Photos first.");
        return link.searchUrl;
      })
      .join("\n");
  }
  return links
    .map((link) => {
      const text = markdown(link, settings);
      if (!text.trim()) throw new LinkingError("The template produced no text. Check Clipmark preferences.");
      return links.length === 1 ? text : "- " + text.replaceAll("\n", "\n  ");
    })
    .join("\n");
}
