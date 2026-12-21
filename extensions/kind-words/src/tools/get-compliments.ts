import { compliments } from "../data/compliments.schema";
import { eligible, SETTINGS_FOR, type Audience, type ComplimentItem, type ToneFilter } from "../lib/compliments";
import { pickFresh } from "../lib/pick";
import { customList, KEYS, readJSON, stringList } from "../lib/storage";

type Input = {
  /** Who it's for: "work" (a teammate), "general" (friends and acquaintances, includes work-safe lines) or "all" (also lines for close friends and family). Defaults to "general". */
  audience?: string;
  /** "warm", "playful" or "sincere". Leave empty for any tone. */
  tone?: string;
  /** How many to return, 1 to 10. Defaults to 5. */
  count?: number;
};

/** Returns ready-made compliments from the user's Kind Words library, including ones they wrote themselves and excluding ones they hid. */
export default async function tool(input: Input = {}) {
  const audience: Audience = input.audience === "work" || input.audience === "all" ? input.audience : "general";
  const tone: ToneFilter =
    input.tone === "warm" || input.tone === "playful" || input.tone === "sincere" ? input.tone : "any";
  const count = Number.isFinite(input.count) ? Math.min(10, Math.max(1, Math.round(input.count as number))) : 5;

  const [hidden, custom] = await Promise.all([
    readJSON(KEYS.hidden, [], stringList),
    readJSON(KEYS.custom, [], customList),
  ]);
  // The commands always offer the user's own compliments; here the audience asked for wins, so a request for
  // work compliments never returns one the user wrote for a close friend.
  let pool: ComplimentItem[] = eligible(
    [...custom.map((c) => ({ ...c, custom: true })), ...compliments.map((c) => ({ ...c, custom: false }))],
    { audience, tone, hidden },
  ).filter((c) => !c.custom || SETTINGS_FOR[audience].includes(c.setting));

  const picked: ComplimentItem[] = [];
  while (picked.length < count && pool.length > 0) {
    const next = pickFresh(pool);
    if (!next) break;
    picked.push(next);
    pool = pool.filter((c) => c.id !== next.id);
  }
  return picked.map((c) => ({ text: c.text, tone: c.tone, for: c.setting, writtenByUser: c.custom }));
}
