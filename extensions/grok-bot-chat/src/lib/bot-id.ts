/** Pulls a bot id out of a share link, or returns a bare id. Names with spaces are rejected. */
export function extractBotId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  if (trimmed.includes("://")) {
    try {
      const url = new URL(trimmed);
      const fromQuery = url.searchParams.get("id")?.trim();
      if (fromQuery && !/\s/u.test(fromQuery)) return decodeURIComponent(fromQuery);
      const parts = url.pathname.split("/").filter(Boolean);
      const last = parts[parts.length - 1];
      if (last && !/\s/u.test(last)) return decodeURIComponent(last);
    } catch {
      return null;
    }
    return null;
  }

  if (/\s/u.test(trimmed)) return null;
  return trimmed;
}

export function validateManualBot(name: string, idInput: string): { name: string; id: string } | null {
  const trimmedName = name.trim();
  const id = extractBotId(idInput);
  if (!trimmedName || !id) return null;
  if (trimmedName.includes("\n")) return null;
  return { name: trimmedName, id };
}
