export function hostname(url: string) {
  try {
    return new URL(url).hostname || url;
  } catch {
    return url;
  }
}

/** 空白区切りの語がすべて含まれるものだけ残す */
export function matches(query: string, ...fields: string[]) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const haystack = fields.join("\n").toLowerCase();
  return words.every((w) => haystack.includes(w));
}

export function plural(count: number, word: string) {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}
