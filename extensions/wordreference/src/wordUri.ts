const scheme = "wordreference://";

export function toWordUri(dictionary: string, word: string): string {
  return `${scheme}${dictionary}/${encodeURIComponent(word)}`;
}

export function parseWordUri(uri: string): { dictionary: string; word: string } | undefined {
  if (!uri.startsWith(scheme)) {
    return undefined;
  }
  const [dictionary, encodedWord] = uri.slice(scheme.length).split("/");
  if (!dictionary || !encodedWord) {
    return undefined;
  }
  try {
    return { dictionary, word: decodeURIComponent(encodedWord) };
  } catch {
    return undefined;
  }
}
