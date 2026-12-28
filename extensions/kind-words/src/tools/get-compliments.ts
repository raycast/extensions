import { eligible, isAudience, libraryWith, type Audience, type ComplimentItem } from "../lib/compliments";
import { pickFresh } from "../lib/pick";
import { customList, KEYS, readJSON, stringList } from "../lib/storage";
import { TONES, type Tone } from "../types";

type Input = {
  /** Who it's for: "work" (a teammate), "general" (friends and acquaintances, includes work-safe lines) or "all" (also lines for close friends and family). Defaults to "work". */
  audience?: Audience;
  /** "warm", "playful" or "sincere". Leave empty for any tone. */
  tone?: Tone;
  /** How many to return, 1 to 10. Defaults to 5. */
  count?: number;
};

/** Returns ready-made compliments from the user's Kind Words library, including ones they wrote themselves and excluding ones they hid. */
export default async function tool(input: Input = {}) {
  const audience = isAudience(input.audience) ? input.audience : "work";
  const tone = TONES.find((t) => t === input.tone) ?? "any";
  const count = Number.isFinite(input.count) ? Math.min(10, Math.max(1, Math.round(input.count as number))) : 5;

  const [hidden, custom] = await Promise.all([
    readJSON(KEYS.hidden, [], stringList),
    readJSON(KEYS.custom, [], customList),
  ]);
  let pool = eligible(libraryWith(custom), { audience, tone, hidden });

  const picked: ComplimentItem[] = [];
  while (picked.length < count && pool.length > 0) {
    const next = pickFresh(pool);
    if (!next) break;
    picked.push(next);
    pool = pool.filter((c) => c.id !== next.id);
  }
  return picked.map((c) => ({ text: c.text, tone: c.tone, for: c.setting, writtenByUser: c.custom }));
}
