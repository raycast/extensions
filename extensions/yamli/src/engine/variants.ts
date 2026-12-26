/*
 * The other ways people write a word: ة ه ا ى endings, the optional alef, hamza
 * and ي/ى. A change is made only where the Latin chunk behind the letter allows it.
 */
import type { Segment } from "./search.ts";

export interface Variant {
  text: string;
  penalty: number;
}

/** A variant and what was changed to make it. */
export interface Spelling extends Variant {
  /** The new final letter of an ending change. */
  ending: string | undefined;
  /** The segment whose alef was added or dropped. */
  alefAt: number | undefined;
  /** That alef was added. */
  alefAdded: boolean;
  /** A hamza or ي/ى change. */
  other: boolean;
  /** Too speculative to offer unless the lexicon has it. */
  onlyAttested: boolean;
  /** The part after the joined clitics, when there are any. */
  stem: string | undefined;
}

interface Change {
  at: number;
  arabic: string;
  penalty: number;
  onlyAttested?: boolean;
}

/** Latin chunks that may end in any of ة ه ا ى. */
const ENDING_SOUNDS = new Set(["a", "aa", "ah", "e", "eh"]);
const HAMZA_ON_ALEF = "أإآ";
const ALEFS = /[اأإآ]$/;

function endingChanges(segments: readonly Segment[]): Change[] {
  const at = segments.length - 1;
  if (at < 1) return [];
  const { latin, arabic } = segments[at]!;
  // ية يه يا, read from eya, iya and the like.
  const ya = /^ي[ةها]$/.test(arabic) && /ah?$/.test(latin);
  const sound = ya ? (latin.endsWith("h") ? "ah" : "a") : latin;
  const letter = ya ? arabic.slice(1) : arabic;
  if (!ENDING_SOUNDS.has(sound) || !/^[ةهاى]$/.test(letter)) return [];
  // ها written as two chunks is the pronoun, inside a whole word.
  const before = segments[at - 1]!;
  if (letter === "ا" && before.arabic === "ه" && before.latin.startsWith("h")) return [];
  const fromTa = letter === "ة" || letter === "ه";
  const long = sound === "a" || sound === "aa" || sound === "ah";
  const targets: [string, number, boolean][] = [
    ["ة", letter === "ه" ? 0.3 : 0.4, true],
    ["ه", letter === "ة" ? 0.3 : 0.5, true],
    ["ا", fromTa ? 0.8 : 0.9, fromTa ? sound === "a" || sound === "aa" : long],
    ["ى", 0.9, !ya && (fromTa ? sound === "a" : long)],
  ];
  return targets
    .filter(([target, , allowed]) => allowed && target !== letter)
    .map(([target, penalty]) => ({
      at,
      arabic: (ya ? "ي" : "") + target,
      penalty,
      // A ى read from an a is noise unless the lexicon has the word.
      onlyAttested: target === "ى",
    }));
}

/** Whether the alef of the segment at `at` starts the word behind a clitic. */
function startsStem(segments: readonly Segment[], at: number): boolean {
  const previous = segments[at - 1]!.arabic;
  const joined = at === 1 && (previous === "و" || previous === "ف");
  // A whole-word hit spells the article letter by letter.
  const before = segments
    .slice(0, at)
    .map((segment) => segment.arabic)
    .join("");
  const article = /^[وف]?(?:[بك]?[اأإ]ل|لل)$/.test(before);
  return segments[at]!.stemStart === true || previous === "ال" || joined || article;
}

/** The alef of a middle a. The article and the first letter of a word keep theirs. */
function alefChanges(segments: readonly Segment[]): Change[] {
  const changes: Change[] = [];
  for (let at = 0; at < segments.length - 1; at++) {
    const { latin, arabic } = segments[at]!;
    let other: string | undefined;
    if (latin === "ya" && arabic === "يا") {
      other = "ي";
    } else if (at > 0 && (latin === "a" || latin === "aa")) {
      if (arabic === "ا" && !startsStem(segments, at)) other = "";
      else if (arabic === "" && !ALEFS.test(segments[at - 1]!.arabic)) other = "ا";
    }
    if (other !== undefined) changes.push({ at, arabic: other, penalty: 0.5 });
  }
  return changes;
}

/** The hamza an alef read from `latin` may carry. */
function seatedAlef(latin: string): string | undefined {
  const vowel = latin.replace(/^2/, "");
  if (vowel.startsWith("aa")) return "آ";
  if (/^[aou]/.test(vowel)) return "أ";
  return /^[ei]/.test(vowel) ? "إ" : undefined;
}

function hamzaChanges(segments: readonly Segment[]): Change[] {
  const changes: Change[] = [];
  segments.forEach(({ latin, arabic }, at) => {
    if (at === 0 || segments[at - 1]!.arabic === "ال") {
      if (arabic && HAMZA_ON_ALEF.includes(arabic)) changes.push({ at, arabic: "ا", penalty: 0.4 });
      const seated = arabic === "ا" ? seatedAlef(latin) : undefined;
      if (seated) changes.push({ at, arabic: seated, penalty: 0.4 });
    }
    if (at === 0 || at === segments.length - 1) return;
    if (arabic === "ؤ") changes.push({ at, arabic: "و", penalty: 0.6 });
    else if (arabic === "ئ") changes.push({ at, arabic: "ي", penalty: 0.6 });
    else if (arabic === "و" && /^[ou]$/.test(latin)) {
      changes.push({ at, arabic: "ؤ", penalty: 0.6, onlyAttested: true });
    } else if (arabic === "ي" && /^[ei]$/.test(latin)) {
      changes.push({ at, arabic: "ئ", penalty: 0.6, onlyAttested: true });
    }
  });
  return changes;
}

function yaChanges(segments: readonly Segment[]): Change[] {
  const at = segments.length - 1;
  if (at < 1) return [];
  const { latin, arabic } = segments[at]!;
  // A ى read from an a belongs to the ending changes.
  if (latin.includes("a") || !/[يى]$/.test(arabic)) return [];
  const last = arabic.endsWith("ي") ? "ى" : "ي";
  return [{ at, arabic: arabic.slice(0, -1) + last, penalty: 0.5 }];
}

/** Every variant with at most one change of each kind, lowest penalty first. */
export function spellings(hit: { text: string; segments: readonly Segment[] }): Spelling[] {
  const { segments } = hit;
  const stemAt = segments.findIndex((segment) => segment.stemStart);
  const orNone = (changes: Change[]): (Change | undefined)[] => [undefined, ...changes];
  const found = new Map<string, Spelling>();
  for (const ending of orNone(endingChanges(segments))) {
    for (const alef of orNone(alefChanges(segments))) {
      for (const hamza of orNone(hamzaChanges(segments))) {
        for (const ya of orNone(yaChanges(segments))) {
          const changes = [ending, alef, hamza, ya].filter((change) => change !== undefined);
          const letters = segments.map((segment) => segment.arabic);
          for (const change of changes) letters[change.at] = change.arabic;
          const text = letters.join("");
          const sum = changes.reduce((total, change) => total + change.penalty, 0);
          const penalty = Math.round(sum * 100) / 100;
          const old = found.get(text);
          if (text === hit.text || (old && old.penalty <= penalty)) continue;
          found.set(text, {
            text,
            penalty,
            ending: ending?.arabic.slice(-1),
            alefAt: alef?.at,
            alefAdded: alef !== undefined && alef.arabic.length > segments[alef.at]!.arabic.length,
            other: Boolean(hamza ?? ya),
            onlyAttested: changes.some((change) => change.onlyAttested),
            stem: stemAt < 0 ? undefined : letters.slice(stemAt).join(""),
          });
        }
      }
    }
  }
  return [...found.values()].sort((a, b) => a.penalty - b.penalty);
}

/** The other spellings of a search hit, without the hit itself, lowest penalty first. */
export function spellingVariants(hit: { text: string; segments: Segment[] }): Variant[] {
  return spellings(hit).map(({ text, penalty }) => ({ text, penalty }));
}
