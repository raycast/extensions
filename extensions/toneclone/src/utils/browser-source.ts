// A tab title can itself be a URL. Only include the hostname as metadata.
// The editable page content is separately reviewed by the user.
export function browserSource(raw?: string) {
  try {
    const url = new URL(raw ?? "");
    if (url.protocol === "http:" || url.protocol === "https:") {
      return { label: url.hostname, url: url.protocol + "//" + url.hostname };
    }
  } catch {
    // Local files, extension pages and malformed URLs have no shareable source.
  }
  return { label: "Browser tab", url: "" };
}

export function pagePreview(content: string, raw?: string) {
  const { label, url: source } = browserSource(raw);
  // The page may echo a canonical URL, omit its fragment, or embed a signed link.
  // Sanitize the initial preview, never the user's subsequent edits.
  const preview = raw && !source ? content.replaceAll(raw, label).replaceAll(encodeURIComponent(raw), label) : content;
  return preview.replace(/https?(?::\/\/|%3A%2F%2F)[^\s<>"\x60)]+/gi, (link) => {
    try {
      const normalized = /^https?%/i.test(link) ? decodeURIComponent(link) : link;
      const url = new URL(normalized);
      if (url.hostname === label || url.username || url.password || url.search || url.hash) return url.hostname;
      return link;
    } catch {
      return "[link]";
    }
  });
}
