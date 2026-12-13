export function webAddress(text: string) {
  const typed = text.trim();
  if (!typed || (!/^https?:\/\//i.test(typed) && /^[a-z][a-z0-9+.-]*:(?!\d)/i.test(typed))) return undefined;
  try {
    const url = new URL(/^https?:\/\//i.test(typed) ? typed : `https://${typed}`);
    return url.protocol === "http:" || url.protocol === "https:" ? url.href : undefined;
  } catch {
    return undefined;
  }
}
