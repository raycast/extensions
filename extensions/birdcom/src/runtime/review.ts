import { display, displayAddress, label } from "./forms";
import type { Values } from "./types";

// Indented code blocks display user content literally, including Markdown
// links and images, without loading remote resources during review.
export function literal(value: unknown): string {
  return display(value)
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => `    ${line}`)
    .join("\n");
}

// Escape CommonMark punctuation so embedded images, HTML and disguised links
// remain text. Raycast may still make a visible URL clickable.
export function plainText(value: unknown): string {
  return display(value)
    .replace(/\r\n?/g, "\n")
    .replace(/[!-/:-@[-`{-~]/g, "\\$&")
    .replace(/\n/g, "  \n");
}

// Keep structured content readable without interpreting customer markup or fetching media.
export function structuredMarkdown(value: unknown, indent = ""): string {
  if (Array.isArray(value))
    return value
      .map((item, index) =>
        item && typeof item === "object"
          ? `${indent}- **Item ${index + 1}**\n${structuredMarkdown(item, indent + "  ")}`
          : `${indent}- ${plainText(item)}`,
      )
      .join("\n");
  if (value && typeof value === "object")
    return Object.entries(value as Values)
      .map(([key, item]) => {
        const nested = item !== null && typeof item === "object";
        return `${indent}- **${plainText(label(key))}:**${nested ? "\n" + structuredMarkdown(item, indent + "  ") : " " + plainText(item)}`;
      })
      .join("\n");
  return indent + plainText(value);
}

export function reviewMarkdown(body: Values, heading = "Review Message"): string {
  const sections = heading ? [`# ${plainText(body.subject || heading)}`] : [];
  const remaining = { ...body };
  const addresses: string[] = [];
  for (const key of ["from", "to", "cc", "bcc", "reply_to"]) {
    if (body[key] !== undefined) addresses.push(`**${label(key)}:** ${plainText(displayAddress(body[key]))}`);
    delete remaining[key];
  }
  if (addresses.length) sections.push(addresses.join("  \n"));
  if (heading && body.subject) delete remaining.subject;
  for (const key of ["subject", "text", "html", "template"]) {
    if (key === "subject" && heading) continue;
    if (body[key] !== undefined) {
      const value = body[key];
      const text = key === "text" && value && typeof value === "object" ? (value as Values) : undefined;
      sections.push(
        `## ${key === "text" ? "Message" : label(key)}\n\n${
          key === "text" || key === "subject"
            ? plainText(text?.body ?? value)
            : key === "html"
              ? literal(value)
              : structuredMarkdown(value)
        }`,
      );
      if (text) {
        const other = { ...text };
        delete other.body;
        if (Object.keys(other).length) remaining.text = other;
        else delete remaining.text;
      } else delete remaining[key];
    }
  }
  if (Array.isArray(body.attachments)) {
    sections.push(
      "## Attachments\n\n" +
        structuredMarkdown(
          body.attachments.map((item: Values) => ({
            filename: item.filename,
            bytes: typeof item.content === "string" ? Buffer.byteLength(item.content, "base64") : 0,
            ...(item.content_id ? { content_id: item.content_id } : {}),
            ...(item.content_type ? { content_type: item.content_type } : {}),
          })),
        ),
    );
    delete remaining.attachments;
  }
  if (Object.keys(remaining).length) sections.push(`## Additional Fields\n\n${structuredMarkdown(remaining)}`);
  return sections.join("\n\n");
}
