const isHighSurrogate = (code: number): boolean => code >= 0xd800 && code <= 0xdbff;
const isLowSurrogate = (code: number): boolean => code >= 0xdc00 && code <= 0xdfff;

/** `text.slice(start, end)` that never cuts an emoji or another two-part character in half. */
export const sliceWhole = (text: string, start: number, end: number): string => {
  let from = Math.max(0, start);
  let to = Math.min(text.length, end);
  if (from > 0 && isLowSurrogate(text.charCodeAt(from))) {
    from++;
  }
  if (to < text.length && to > from && isHighSurrogate(text.charCodeAt(to - 1))) {
    to--;
  }
  return text.slice(from, to);
};
