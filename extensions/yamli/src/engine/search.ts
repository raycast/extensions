/*
 * A beam search over the Latin word. It reads the word chunk by chunk through the
 * rules while walking the lexicon as a trie, with clitics around the stem. A second
 * pass without the lexicon spells words the lexicon does not have.
 */
import { BOUNDARY, buildCharModel, letterCode, type CharModel } from './charModel.ts';
import {
  ARTICLE_GROUP,
  ASSIMILATED_ARTICLE,
  CLITIC_COST,
  COMMON_CLITIC_COST,
  CONJUNCTION_GROUP,
  LONE_NEGATION_COST,
  NEGATION_GROUP,
  NEGATION_SUFFIX_GROUP,
  PREFIXES,
  STEM_WEIGHT,
  STEM_ZIPF_CAP,
  SUFFIXES,
  VOCATIVE_CLITIC_COST,
  VOCATIVE_GROUP,
  assimilates,
} from './clitics.ts';
import type { Lexicon, Range } from './lexicon.ts';
import { MAX_CHUNK, consonantChunks, rulesAt } from './rules.ts';
import type { Dialect } from './types.ts';

export interface Segment {
  latin: string;
  arabic: string;
  /** The first chunk of a stem that follows a clitic. */
  stemStart?: true;
}

export interface Hit {
  text: string;
  score: number;
  cost: number;
  kind: 'lexicon' | 'clitic' | 'generated';
  segments: Segment[];
}

export interface Searcher {
  /** `latin` as `normalizeLatin` returns it. Best first, unique text, at most 40. */
  search(latin: string, dialect: Dialect): Hit[];
}

const BEAM = 300;
const GENERATED_BEAM = 40;
const MAX_HITS = 40;
const COST_WEIGHT = 1.5;
/** Writing one letter for each of two equal Latin consonants. */
const REPEAT_COST = 1;
/**
 * s+h, t+h and the like read as two letters, though they usually spell one sound.
 * Charged in guessed words only: a lexicon stem with both letters is evidence enough.
 */
const SPLIT_SOUND_COST = 1;
/** ما or م that no final ش closes. */
const OPEN_NEGATION_COST = 1;
/** A bare final a read as the pronoun ها, on top of the clitic. */
const BARE_HA_COST = 0.6;
/** The Latin vowels of a final ا ى ة. */
const A_SOUNDS = new Set(['a', 'aa', 'ah']);
const GENERATED_BASE = 2.5;
const GENERATED_MARGIN = 0.5;
const MIN_STEM = 2;
/** How far the ة reading is put behind its own plural. */
const BEHIND_PLURAL = 0.01;

/*
 * Phases. Below STEM the value is the first prefix group still allowed.
 * After the stem it says which suffix groups may follow.
 */
const STEM = PREFIXES.length + 1;
/** The stem's ة was written t; an object or dative suffix must follow. */
const TA = STEM + 1;
/** AFTER + g: suffix groups g and later may follow. */
const AFTER = TA;

interface Trace {
  parent: Trace | undefined;
  latin: string;
  arabic: string;
  cost: number;
  stemStart?: true;
}

interface State extends Trace {
  phase: number;
  prefix: string;
  negated: boolean;
  article: boolean;
  /** The stem: the lexicon words that start with it. */
  range: Range;
  ta: boolean;
  suffix: string;
}

interface Generated extends Trace {
  text: string;
  /** The last two letter codes, and the log probability so far. */
  a: number;
  b: number;
  log: number;
}

type Found = Omit<Hit, 'segments'> & { trace: Trace };

export function createSearcher(lexicon: Lexicon): Searcher {
  let model: CharModel | undefined;
  return {
    search(latin, dialect) {
      if (!latin) return [];
      const found = searchLexicon(lexicon, latin, dialect);
      let best = -Infinity;
      for (const hit of found.values()) best = Math.max(best, hit.score);
      const cap = found.size ? best - GENERATED_MARGIN : Infinity;
      model ??= buildCharModel(lexicon);
      // Sorted before the cap, which ties them; the stable sort below keeps this order.
      const generated = generate(model, latin, dialect).sort((a, b) => b.score - a.score);
      for (const hit of generated) {
        if (found.has(hit.text)) continue;
        // A lexicon hit ends in its stem or in a clitic; only a guess can end in noise.
        if (doubtfulEnding(hit.trace) && lexicon.indexOf(hit.text) < 0) continue;
        found.set(hit.text, { ...hit, score: Math.min(hit.score, cap) });
      }
      return [...found.values()]
        .sort((a, b) => b.score - a.score)
        .slice(0, MAX_HITS)
        .map(({ trace, ...hit }) => ({ ...hit, segments: segmentsOf(trace) }));
    },
  };
}

/**
 * An ending that is noise in a guessed word: ى read from an a, or
 * ة ه ى behind an h, where the a is rather that of the pronoun ها.
 */
function doubtfulEnding({ parent, latin, arabic }: Trace): boolean {
  if (!A_SOUNDS.has(latin)) return false;
  if (arabic.endsWith('ى')) return true;
  return (
    (arabic === 'ة' || arabic === 'ه') && parent?.arabic === 'ه' && parent.latin.startsWith('h')
  );
}

const splitSoundCost = (previous: string, chunk: string): number =>
  chunk.startsWith('h') && /[sckgtd]$/.test(previous) ? SPLIT_SOUND_COST : 0;

function segmentsOf(trace: Trace): Segment[] {
  const segments: Segment[] = [];
  for (let at: Trace = trace; at.parent; at = at.parent) {
    const segment: Segment = { latin: at.latin, arabic: at.arabic };
    if (at.stemStart) segment.stemStart = true;
    segments.push(segment);
  }
  return segments.reverse();
}

/** Keeps the best entry for each key. */
function keep<T>(map: Map<string, T>, key: string, value: T, rank: (value: T) => number): void {
  const old = map.get(key);
  if (old === undefined || rank(value) < rank(old)) map.set(key, value);
}

function cheapest<T>(map: Map<string, T>, size: number, rank: (value: T) => number): T[] {
  const values = [...map.values()];
  if (values.length <= size) return values;
  return values.sort((a, b) => rank(a) - rank(b)).slice(0, size);
}

const costOf = (state: State): number => state.cost;

function searchLexicon(lexicon: Lexicon, latin: string, dialect: Dialect): Map<string, Found> {
  const end = latin.length;
  const beams = Array.from({ length: end + 1 }, () => new Map<string, State>());

  const push = (at: number, state: State): void => {
    const { phase, negated, article, prefix, range, ta, suffix } = state;
    const key = `${phase},${+negated}${+article}${+ta},${range.lo},${range.depth},${prefix},${suffix}`;
    keep(beams[at]!, key, state, costOf);
  };

  const walk = (range: Range, letters: string): Range | undefined => {
    let at: Range | undefined = range;
    for (let i = 0; at && i < letters.length; i++) at = lexicon.child(at, letters[i]!);
    return at;
  };

  const readPrefixes = (state: State, i: number): void => {
    for (let group = state.phase; group < PREFIXES.length; group++) {
      const clitic =
        group === CONJUNCTION_GROUP || group === ARTICLE_GROUP
          ? COMMON_CLITIC_COST
          : group === VOCATIVE_GROUP
            ? VOCATIVE_CLITIC_COST
            : CLITIC_COST;
      const next = (chunk: string, arabic: string): void => {
        // After ل the article loses its alef: للبيت.
        if (group === ARTICLE_GROUP && state.prefix.endsWith('ل')) arabic = 'ل';
        push(i + chunk.length, {
          ...state,
          parent: state,
          latin: chunk,
          arabic,
          stemStart: undefined,
          cost: state.cost + clitic,
          phase: group + 1,
          prefix: state.prefix + arabic,
          negated: state.negated || group === NEGATION_GROUP,
          article: state.article || group === ARTICLE_GROUP,
        });
      };
      for (const [chunk, arabic] of PREFIXES[group]!) {
        if (latin.startsWith(chunk, i)) next(chunk, arabic);
      }
      const vowel = latin[i]!;
      if (
        group === ARTICLE_GROUP &&
        ASSIMILATED_ARTICLE.has(vowel) &&
        assimilates(latin.slice(i + 1))
      ) {
        next(vowel, 'ال');
      }
    }
  };

  const readStem = (state: State, i: number): void => {
    for (let length = 1; length <= MAX_CHUNK && i + length <= end; length++) {
      const chunk = latin.slice(i, i + length);
      const repeats = state.phase === STEM && chunk === state.latin && consonantChunks.has(chunk);
      const first = state.range.depth === 0;
      for (const [arabic, cost] of rulesAt(latin, i, i + length, first, dialect)) {
        const range = walk(state.range, arabic);
        if (!range) continue;
        const repeat = repeats && arabic === state.arabic ? REPEAT_COST : 0;
        push(i + length, {
          ...state,
          parent: state,
          latin: chunk,
          arabic,
          cost: state.cost + cost + repeat,
          phase: STEM,
          range,
          stemStart: first && state.prefix ? true : undefined,
        });
      }
    }
    if (latin[i] === 't' && state.range.depth >= MIN_STEM - 1) {
      const range = lexicon.child(state.range, 'ة');
      if (range && lexicon.terminal(range) >= 0) {
        const next = { parent: state, latin: 't', arabic: 'ت', phase: TA, range, ta: true };
        push(i + 1, { ...state, ...next, stemStart: undefined });
      }
    }
  };

  const readSuffixes = (state: State, i: number): void => {
    if (state.range.depth < MIN_STEM || lexicon.terminal(state.range) < 0) return;
    const first = state.phase > AFTER ? state.phase - AFTER : 0;
    const last = state.phase === TA ? NEGATION_SUFFIX_GROUP : SUFFIXES.length;
    for (let group = first; group < last; group++) {
      const lone = group === NEGATION_SUFFIX_GROUP && !state.negated ? LONE_NEGATION_COST : 0;
      for (const [chunk, arabic] of SUFFIXES[group]!) {
        if (!latin.startsWith(chunk, i)) continue;
        const bare = chunk === 'a' && arabic === 'ها' ? BARE_HA_COST : 0;
        push(i + chunk.length, {
          ...state,
          parent: state,
          latin: chunk,
          arabic,
          stemStart: undefined,
          cost: state.cost + CLITIC_COST + lone + bare,
          phase: AFTER + group + 1,
          suffix: state.suffix + arabic,
        });
      }
    }
  };

  push(0, {
    parent: undefined,
    latin: '',
    arabic: '',
    cost: 0,
    phase: 0,
    prefix: '',
    negated: false,
    article: false,
    range: lexicon.root(),
    ta: false,
    suffix: '',
  });
  for (let i = 0; i < end; i++) {
    for (const state of cheapest(beams[i]!, BEAM, costOf)) {
      if (state.phase < STEM) readPrefixes(state, i);
      if (state.phase <= STEM) readStem(state, i);
      if (state.phase >= STEM) readSuffixes(state, i);
    }
  }

  const found = new Map<string, Found>();
  for (const state of beams[end]!.values()) {
    const { phase, prefix, negated, range, ta, suffix } = state;
    if (phase < STEM || phase === TA) continue;
    const index = lexicon.terminal(range);
    const split = prefix !== '' || suffix !== '';
    if (index < 0 || (split && range.depth < MIN_STEM)) continue;
    const word = lexicon.word(index);
    if (state.article && word.startsWith('ال')) continue;
    const text = prefix + (ta ? word.slice(0, -1) + 'ت' : word) + suffix;
    const zipf = lexicon.zipf(index, dialect);
    // A frequent stem is easy to reach by a wrong split, so it counts for less.
    const frequency = split ? STEM_WEIGHT * Math.min(zipf, STEM_ZIPF_CAP) : zipf;
    const cost = state.cost + (negated && !suffix.endsWith('ش') ? OPEN_NEGATION_COST : 0);
    const score = frequency - COST_WEIGHT * cost;
    const old = found.get(text);
    if (old && old.score >= score) continue;
    const kind = split ? 'clitic' : 'lexicon';
    found.set(text, { text, score, cost, kind, trace: state });
  }
  if (latin.endsWith('at')) preferPlural(found);
  return found;
}

/**
 * A final at is read ة (حياة, hayat) or ات. Where one word has both, the plural is
 * what was meant: 7agat is حاجات before حاجة.
 */
function preferPlural(found: ReadonlyMap<string, Found>): void {
  for (const [text, hit] of found) {
    const plural = text.endsWith('ة') ? found.get(text.slice(0, -1) + 'ات') : undefined;
    if (plural) hit.score = Math.min(hit.score, plural.score - BEHIND_PLURAL);
  }
}

/** Lower is better: the score's cost and model terms, negated. */
const generatedRank = (state: Generated): number =>
  COST_WEIGHT * state.cost - state.log / Math.max(1, state.text.length);

function generate(model: CharModel, latin: string, dialect: Dialect): Found[] {
  const end = latin.length;
  const beams = Array.from({ length: end + 1 }, () => new Map<string, Generated>());
  beams[0]!.set('', {
    parent: undefined,
    latin: '',
    arabic: '',
    cost: 0,
    text: '',
    a: BOUNDARY,
    b: BOUNDARY,
    log: 0,
  });

  for (let i = 0; i < end; i++) {
    for (const state of cheapest(beams[i]!, GENERATED_BEAM, generatedRank)) {
      for (let length = 1; length <= MAX_CHUNK && i + length <= end; length++) {
        const chunk = latin.slice(i, i + length);
        const repeats = chunk === state.latin && consonantChunks.has(chunk);
        for (const [arabic, cost] of rulesAt(latin, i, i + length, !state.text, dialect)) {
          let { a, b, log } = state;
          for (let at = 0; at < arabic.length; at++) {
            const code = letterCode(arabic, at);
            log += model.log(a, b, code);
            a = b;
            b = code;
          }
          const repeat = repeats && arabic === state.arabic ? REPEAT_COST : 0;
          const split = splitSoundCost(state.latin, chunk);
          const text = state.text + arabic;
          const next = {
            parent: state,
            latin: chunk,
            arabic,
            cost: state.cost + cost + repeat + split,
            text,
            a,
            b,
            log,
          };
          keep(beams[i + length]!, text, next, generatedRank);
        }
      }
    }
  }

  return cheapest(beams[end]!, GENERATED_BEAM, generatedRank)
    .filter((state) => state.text)
    .map((state) => {
      const log = state.log + model.log(state.a, state.b, BOUNDARY);
      const score = GENERATED_BASE + log / (state.text.length + 1) - COST_WEIGHT * state.cost;
      return { text: state.text, score, cost: state.cost, kind: 'generated', trace: state };
    });
}
