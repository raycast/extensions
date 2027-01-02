/* Ranking and list composition: picks, overrides, search hits and spelling variants. */
import { Lexicon } from "./lexicon.ts";
import { digitsOf, normalizeLatin } from "./normalize.ts";
import { lookupOverride, splitProclitic } from "./overrides.ts";
import { createSearcher, type Hit } from "./search.ts";
import { joinArabic, transliterateText, type JoinWord } from "./text.ts";
import type { Dialect } from "./types.ts";
import { UserDictionary, type PickStore } from "./userDictionary.ts";
import { spellings, type Spelling } from "./variants.ts";

export type CandidateSource = "learned" | "override" | "lexicon" | "clitic" | "generated" | "variant" | "latin";

export interface Candidate {
  text: string;
  source: CandidateSource;
  /** In zipf units; higher is better within one list. */
  score: number;
}

export interface EngineOptions {
  /** A lexicon, or the data of one. */
  lexicon: Lexicon | string;
  dialect?: Dialect;
  store?: PickStore;
  limit?: number;
}

export interface Engine {
  dialect: Dialect;
  readonly user: UserDictionary;
  /** Whether the digits of `word` are a number, as in 100USD, not letters as in 27med. */
  isAmount(word: string): boolean;
  /** Arabic candidates for one Latin word, best first, the word itself last. */
  suggest(word: string, options?: { limit?: number; dialect?: Dialect }): Candidate[];
  /** Remembers that `arabic` was chosen for `latin`. */
  pick(latin: string, arabic: string): void;
  /** The words of a sentence with single spaces, a standalone ال as part of the word after it. */
  join(words: readonly JoinWord[]): string;
  /** Running text with each Arabizi word replaced by its top candidate. */
  transliterate(text: string): string;
}

const DEFAULT_LIMIT = 10;
/** The places in the list held for other spellings of the best hit. */
const GUARANTEED = 5;
const LATIN_SCORE = 0;
/*
 * What makes a hit a known word: a guess, a word taken apart, or a far-fetched
 * spelling does not outweigh a number.
 */
const WORD_COST = 1.2;
const WORD_SCORE = 2;
/** Neither a phrase nor a picked Latin word: only these can follow a prefix. */
const ONE_ARABIC_WORD = /^[\u0621-\u064A]+$/;

interface Ranked extends Candidate {
  attested: boolean;
}

/**
 * The ending and alef spellings of the best hit that must be in the list: a grid
 * with one alef position. ا and ى endings, rarer in writing, come after the rest.
 * An alef added to a word, making no word, is not one of them.
 */
function guaranteed(best: string, found: readonly Spelling[], attested: (text: string) => boolean): string[] {
  const noise = (spelling: Spelling): boolean => spelling.alefAdded && !attested(spelling.text) && attested(best);
  const simple = found.filter((spelling) => !spelling.other && !noise(spelling));
  const alefs = simple.filter((spelling) => spelling.alefAt !== undefined);
  const alef = (alefs.find((spelling) => attested(spelling.text)) ?? alefs[0])?.alefAt;
  const rare = (spelling: Spelling): number => +(spelling.ending === "ا" || spelling.ending === "ى");
  return simple
    .filter((spelling) => spelling.alefAt === undefined || spelling.alefAt === alef)
    .sort((a, b) => rare(a) - rare(b) || a.penalty - b.penalty || +attested(b.text) - +attested(a.text))
    .slice(0, GUARANTEED)
    .map((spelling) => spelling.text);
}

/** The search hits and the variants of the best one, best first. */
function rank(hits: readonly Hit[], lexicon: Lexicon): { ranked: Ranked[]; best: string | undefined; held: string[] } {
  const attested = (text: string): boolean => lexicon.indexOf(text) >= 0;
  const pool = new Map<string, Ranked>();
  for (const { text, kind, score } of hits) {
    pool.set(text, { text, source: kind, score, attested: attested(text) });
  }
  const best = hits[0];
  const found = best
    ? spellings(best).filter(
        ({ text, stem, onlyAttested }) => !onlyAttested || attested(text) || (stem !== undefined && attested(stem)),
      )
    : [];
  for (const { text, penalty } of found) {
    const score = best!.score - penalty;
    const hit = pool.get(text);
    if (!hit) pool.set(text, { text, source: "variant", score, attested: attested(text) });
    else {
      hit.score = Math.max(hit.score, score);
      // A guess that is also a spelling of the best hit is better explained as one.
      if (hit.source === "generated") hit.source = "variant";
    }
  }
  const ranked = [...pool.values()].sort((a, b) => b.score - a.score || +b.attested - +a.attested);
  return { ranked, best: best?.text, held: best ? guaranteed(best.text, found, attested) : [] };
}

/** `limit` as a whole number of at least 1, or `fallback` when it is not a number. */
const asLimit = (limit: number | undefined, fallback: number): number =>
  limit === undefined || Number.isNaN(limit) ? fallback : Math.max(1, Math.floor(limit));

/** An engine over one lexicon; picks are remembered in `store` if there is one. */
export function createEngine(options: EngineOptions): Engine {
  const lexicon = typeof options.lexicon === "string" ? Lexicon.decode(options.lexicon) : options.lexicon;
  const searcher = createSearcher(lexicon);
  /** Whether `latin` reads as a word of the lexicon; in any dialect, so that pick keys stay. */
  const isWord = (latin: string): boolean =>
    searcher
      .search(normalizeLatin(latin), "both")
      .some(({ kind, cost, score }) => kind === "lexicon" && cost <= WORD_COST && score >= WORD_SCORE);
  const isAmount = (word: string): boolean => {
    const digits = digitsOf(word);
    return digits === "number" || (digits === "unsure" && !isWord(word));
  };
  const user = new UserDictionary(options.store, undefined, isAmount);
  const defaultLimit = asLimit(options.limit, DEFAULT_LIMIT);

  /**
   * The picks and overrides of the word behind a و or ف, with the prefix put back.
   * Picks count only for words that have overrides: a pick for `rah` must not change `farah`.
   */
  const prefixed = (input: string, dialect: Dialect): { learned: string[]; overrides: string[] } => {
    const splits = splitProclitic(input);
    const join = (spellingsOf: (rest: string) => readonly string[]): string[] =>
      splits.flatMap(({ prefix, rest }) =>
        spellingsOf(rest)
          .filter((text) => ONE_ARABIC_WORD.test(text))
          .map((text) => prefix + text),
      );
    return {
      learned: join((rest) => (lookupOverride(rest) ? user.lookup(rest).map((pick) => pick.arabic) : [])),
      overrides: join((rest) => lookupOverride(rest, dialect) ?? []),
    };
  };

  const suggest = (word: string, dialect: Dialect, limit: number): Candidate[] => {
    const input = word.trim();
    if (!input) return [];
    const latin: Candidate = { text: input, source: "latin", score: LATIN_SCORE };
    const learned = user.lookup(input).map((pick) => pick.arabic);

    const picked = learned.map((text): Candidate => ({ text, source: "learned", score: 1 }));
    if (/^\d+$/.test(input)) {
      const indic = input.replace(/\d/g, (digit) => String.fromCharCode(0x660 + Number(digit)));
      const list: Candidate[] = [latin, { text: indic, source: "generated", score: LATIN_SCORE }];
      return unique([...picked, ...list]).slice(0, limit);
    }
    const amount = isAmount(input);
    // Read as letters, 100USD would lose its number.
    if (amount && /[01]/.test(input)) return unique([...picked, latin]).slice(0, limit);

    const { ranked, best, held } = rank(searcher.search(normalizeLatin(input), dialect), lexicon);
    const top = ranked[0]?.score ?? LATIN_SCORE;
    const head = (texts: readonly string[], source: CandidateSource, score: number): Candidate[] =>
      texts.map((text) => ({ text, source, score }));
    const known = lookupOverride(input, dialect);
    const behind = learned.length || known ? undefined : prefixed(input, dialect);
    const picks = head(behind?.learned ?? learned, "learned", top + 2);
    const all = unique([
      ...picks,
      ...head(behind?.overrides ?? known ?? [], "override", top + 1),
      ...ranked.map(({ text, source, score }) => ({ text, source, score })),
    ]);

    // The Latin word takes the last place, unless there is only one.
    const room = limit === 1 ? 1 : limit - 1;
    const byText = new Map(all.map((candidate) => [candidate.text, candidate]));
    const overridden = all.filter((candidate) => candidate.source === "override");
    const places = best === undefined ? held : [best, ...held];
    const keep = new Set(
      [...picks, ...all.slice(0, 1), ...overridden, ...places.map((text) => byText.get(text)!), ...all].map(
        (candidate) => candidate.text,
      ),
    );
    const kept = new Set([...keep].slice(0, room));
    const list = all.filter((candidate) => kept.has(candidate.text));
    if (list.length < limit && !kept.has(input)) list.push(latin);
    return amount ? unique([...picked, latin, ...list]).slice(0, limit) : list;
  };

  const frequency = (word: string): number => {
    const index = lexicon.indexOf(word);
    return index < 0 ? 0 : lexicon.zipf(index, "both");
  };

  const engine: Engine = {
    dialect: options.dialect ?? "both",
    user,
    isAmount,
    suggest(word, { limit, dialect = engine.dialect } = {}) {
      return suggest(word, dialect, asLimit(limit, defaultLimit));
    },
    pick(latin, arabic) {
      user.record(latin, arabic);
    },
    join(words) {
      return joinArabic(words, frequency);
    },
    transliterate(text) {
      const convert = (word: string): string => engine.suggest(word, { limit: 1 })[0]!.text;
      return transliterateText(text, convert, frequency, isWord);
    },
  };
  return engine;
}

/** The first candidate of each text. */
function unique(candidates: readonly Candidate[]): Candidate[] {
  const found = new Map<string, Candidate>();
  for (const candidate of candidates) {
    if (!found.has(candidate.text)) found.set(candidate.text, candidate);
  }
  return [...found.values()];
}
