// Fuzzy matching in the spirit of VS Code Quick Open and JetBrains "Go to File":
// exact > prefix > substring at a word start > substring > subsequence,
// with bonuses for consecutive characters and for hitting word starts (camelCase, after - _ . / space).

const SEPARATORS = new Set(["-", "_", ".", "/", " ", "@", "+"]);

/** Indexes in `original` where a word starts. */
export function wordStarts(original: string): Set<number> {
  const starts = new Set<number>();
  for (let i = 0; i < original.length; i++) {
    const c = original[i];
    const prev = i > 0 ? original[i - 1] : "";
    if (i === 0 || SEPARATORS.has(prev)) {
      if (!SEPARATORS.has(c)) starts.add(i);
      continue;
    }
    const isUpper = c >= "A" && c <= "Z";
    const prevLower = prev >= "a" && prev <= "z";
    const isDigit = c >= "0" && c <= "9";
    const prevDigit = prev >= "0" && prev <= "9";
    if ((isUpper && prevLower) || (isDigit && !prevDigit)) starts.add(i);
  }
  return starts;
}

/**
 * Score one query token against a target.
 * `lower` is the lower-cased target, `original` keeps the case for camelCase detection.
 * Returns -1 when the token does not match.
 */
export function scoreToken(token: string, lower: string, original: string): number {
  if (!token) return 0;
  if (lower === token) return 1000;
  const lenGap = lower.length - token.length;
  const idx = lower.indexOf(token);
  if (idx === 0) return 850 - Math.min(lenGap, 100);
  if (idx > 0) {
    const starts = wordStarts(original);
    const atWord = starts.has(idx);
    const end = idx + token.length;
    // The token is a whole word of the target ("gate" in "acme-gate"): almost as good as a prefix.
    const wholeWord = atWord && (end === lower.length || starts.has(end) || SEPARATORS.has(lower[end]));
    const base = wholeWord ? 820 : atWord ? 720 : 600;
    return base - Math.min(lenGap, 100) - Math.min(idx, 50);
  }
  return subsequenceScore(token, lower, original);
}

/** True when token[from..] appears in order in lower[start..]. */
function fits(token: string, from: number, lower: string, start: number): boolean {
  let pos = start;
  for (let i = from; i < token.length; i++) {
    pos = lower.indexOf(token[i], pos);
    if (pos === -1) return false;
    pos++;
  }
  return true;
}

/** Subsequence match; prefers word starts and consecutive runs. 0–450, or -1. */
export function subsequenceScore(token: string, lower: string, original: string): number {
  if (token.length > lower.length) return -1;
  // Cheap reject: every character must appear in order.
  let probe = 0;
  for (let i = 0; i < token.length; i++) {
    probe = lower.indexOf(token[i], probe);
    if (probe === -1) return -1;
    probe++;
  }
  const starts = wordStarts(original);
  let score = 0;
  let pos = 0;
  let prevMatch = -2;
  for (let i = 0; i < token.length; i++) {
    const ch = token[i];
    // Prefer the next word start that carries this character, if it does not skip a nearer consecutive hit
    // and the rest of the token still fits after it (otherwise keep the nearer hit so the match is not lost).
    let hit = lower.indexOf(ch, pos);
    if (hit !== -1 && hit !== prevMatch + 1) {
      for (let j = hit; j !== -1; j = lower.indexOf(ch, j + 1)) {
        if (starts.has(j)) {
          if (fits(token, i + 1, lower, j + 1)) hit = j;
          break;
        }
      }
    }
    if (hit === -1) return -1;
    let s = 10;
    if (hit === prevMatch + 1) s += 15;
    if (starts.has(hit)) s += 25;
    if (hit === 0) s += 15;
    s -= Math.min(hit - pos, 10);
    score += s;
    prevMatch = hit;
    pos = hit + 1;
  }
  // Normalise: longer targets that only loosely contain the token score lower.
  const density = token.length / lower.length;
  return Math.max(1, Math.min(450, Math.round(score * (0.6 + 0.4 * density) * 2)));
}

/** Split a query into tokens. Tokens containing "/" are path tokens. */
export function tokenize(query: string): string[] {
  return query.trim().toLowerCase().split(/\s+/).filter(Boolean);
}

export function normalizeQuery(query: string): string {
  return tokenize(query).join(" ");
}

const CJK = /[぀-ヿ㐀-鿿가-힯]/;
export function isCjk(text: string): boolean {
  return CJK.test(text);
}
