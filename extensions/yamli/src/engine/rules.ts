/*
 * Latin chunk -> Arabic spellings and their costs, in zipf units.
 * An entry is letters followed by the cost; `∅` is no letter and `1/2` is
 * egyptian/msa when the two differ. A space separates entries.
 */
import type { Dialect } from './types.ts';

/** `closing` is a middle chunk with one Latin consonant letter after it. */
type Position = 'start' | 'middle' | 'closing' | 'participle' | 'end';
export type Rule = readonly [arabic: string, cost: number];

/** Longest Latin chunk in the tables, a doubled pair included. */
export const MAX_CHUNK = 5;

type Table = [chunks: string, spellings: string][];

/** Read the same everywhere; each may also be written twice. */
const CONSONANTS: Table = [
  ['b p', 'ب0'],
  ['t', 'ت0 ط.4'],
  ['th', 'ث.2 ذ.5 ت.8'],
  ['g', 'ج0/.6 غ1.2/.8 ق1.2'],
  ['j', 'ج0'],
  ['7', 'ح0'],
  ['h', 'ه0 ح.6'],
  ["kh 5 7'", 'خ0'],
  ['x', 'كس.4 خ.8'],
  ['d', 'د0 ض.6'],
  ['dh', 'ذ.1 ض.5 ظ.5'],
  ['z', 'ز0 ذ.5 ظ.6'],
  ['r', 'ر0'],
  ['l', 'ل0'],
  ['m', 'م0'],
  ['n', 'ن0'],
  ['f v', 'ف0'],
  ['w', 'و0'],
  ['y', 'ي0'],
  ['k', 'ك0 ق1'],
  ['s', 'س0 ص.3 ث.8'],
  ['sh', 'ش0'],
  ['ch', 'ش.1 تش.8'],
  ['4', 'ش.3'],
  ['3', 'ع0'],
  ["3' gh", 'غ0'],
  ['6', 'ط0'],
  ["6'", 'ظ0'],
  ['9', 'ص0 ق.6'],
  ["9'", 'ض0'],
  ['8', 'ق.2 غ.2'],
  ['q', 'ق0'],
  ['c', 'ك.3 س.6'],
];

/** Never doubled into one letter. */
const MARKS: Table = [
  ['2', 'أ.1 ء.2 ئ.2 ؤ.4 ا.3 إ.3 آ.5 ق.2/1.5 ∅1'],
  ["'", '∅.3 ع.6 ء.6'],
];

/** As a cost, a reading that one dialect does not have. */
const NEVER = 99;

const VOWELS: Record<Exclude<Position, 'closing' | 'participle'>, Table> = {
  start: [
    // ق: the egyptian glottal stop left unwritten (albi, ahwa).
    ['a', `ا.1 أ.1 إ1 آ.8 ع1.4 ق1.25/${NEVER}`],
    ['aa 2a', 'آ.2 ا.2 أ.3'],
    ['e', `إ.2 ا.2 أ.7 ∅1.3 اي.7 ق1.25/${NEVER}`],
    ['i', 'إ.2 ا.2 أ.7 ∅1.3 اي.7'],
    ['ee ei ai ay', 'اي.2 إي.3 أي.3'],
    ['o', `أ.2 ا.3 او.5 أو.5 ق1.25/${NEVER}`],
    ['u', 'أ.2 ا.3 او.5 أو.5'],
    ['oo ou au aw ow', 'او.2 أو.2'],
  ],
  middle: [
    ['a', '∅.25 ا.3'],
    ['aa', 'ا0 ∅1.5'],
    ['e', '∅.15 ي.5 ا1'],
    ['i', '∅.25 ي.3'],
    ['ee', 'ي.05 ∅1.5'],
    ['ii ie ei ey eyy', 'ي.05'],
    ['ai ay ayy', 'ي.05 اي.6'],
    ['o u', '∅.3 و.3'],
    ['oo ou uu', 'و.05'],
    ['ow aw au', 'و.05 او.6'],
  ],
  end: [
    ['a', 'ا.3 ة.3 ه.4 ى.4 اء1.1 ∅1.5'],
    ['ah', 'ة.1 ه.2 اة.4 اه.6 ا.9'],
    ['aa', 'ا0 ى.4 اء.5 ة1.2'],
    ['e', 'ه.3 ة.3 ي.6 ∅1.5'],
    ['eh', 'ه.3 ة.3 ∅1.5'],
    ['ay', 'اي.1'],
    ['i y ee ii', 'ي0 ى.5'],
    ['o oo ou', 'و.1 ه.4 وا.4'],
    // ∅: the case and mood vowel, written uridu and not spelt (أريد).
    ['u', 'و.1 ه.4 وا.4 ∅1.8/1.2'],
    ['oh uh', 'ه.1 وه.4'],
    ['eya iya ia eyya iyya eyah iyah iah eyyah iyyah', 'ية.1 يه.2 يا.3'],
    // Tanween: shokran is شكرا.
    ['an en', 'ا.8'],
  ],
};

type Costs = Map<string, [egyptian: number, msa: number]>;

function parse(spellings: string): [string, number, number][] {
  return spellings.split(' ').map((entry) => {
    const [, letters, egyptian, msa] = /^([^\d.]+)([\d.]+)(?:\/([\d.]+))?$/.exec(entry)!;
    return [letters === '∅' ? '' : letters!, Number(egyptian), Number(msa ?? egyptian)];
  });
}

function add(
  into: Map<string, Costs>,
  chunk: string,
  letters: string,
  egyptian: number,
  msa: number,
): void {
  let costs = into.get(chunk);
  if (!costs) into.set(chunk, (costs = new Map()));
  const old = costs.get(letters);
  costs.set(letters, old ? [Math.min(old[0], egyptian), Math.min(old[1], msa)] : [egyptian, msa]);
}

function addTable(into: Map<string, Costs>, table: Table): void {
  for (const [chunks, spellings] of table) {
    for (const chunk of chunks.split(' ')) {
      for (const [letters, egyptian, msa] of parse(spellings))
        add(into, chunk, letters, egyptian, msa);
    }
  }
}

export const consonantChunks: ReadonlySet<string> = new Set(
  CONSONANTS.flatMap(([chunks]) => chunks.split(' ')),
);

function build(position: keyof typeof VOWELS): Map<string, Costs> {
  const table = new Map<string, Costs>();
  addTable(table, CONSONANTS);
  for (const chunk of consonantChunks) {
    for (const [letters, [egyptian, msa]] of table.get(chunk)!) {
      add(table, chunk + chunk, letters, egyptian, msa);
      add(table, chunk + chunk, letters + letters, egyptian + 1, msa + 1);
    }
  }
  addTable(table, MARKS);
  addTable(table, VOWELS[position]);
  return table;
}

function resolve(table: Map<string, Costs>, dialect: Dialect): Map<string, Rule[]> {
  const resolved = new Map<string, Rule[]>();
  for (const [chunk, costs] of table) {
    const rules: Rule[] = [];
    for (const [letters, [egyptian, msa]] of costs) {
      const cost =
        dialect === 'egyptian' ? egyptian : dialect === 'msa' ? msa : Math.min(egyptian, msa);
      if (cost < NEVER) rules.push([letters, cost]);
    }
    resolved.set(chunk, rules);
  }
  return resolved;
}

/* An a before the last consonant may well be a long one, so dropping it costs more. */
const closing = build('middle');
closing.set('a', new Map(closing.get('a')).set('', [0.35, 0.35]));

/* And one before a consonant, an e and the last consonant: 3aref, kateb (فاعل). */
const participle = build('middle');
participle.set('a', new Map(participle.get('a')).set('', [0.5, 0.5]));

const POSITIONS = {
  start: build('start'),
  middle: build('middle'),
  closing,
  participle,
  end: build('end'),
};

const cache = new Map<Dialect, Record<Position, Map<string, Rule[]>>>();

function tablesFor(dialect: Dialect): Record<Position, ReadonlyMap<string, readonly Rule[]>> {
  let tables = cache.get(dialect);
  if (!tables) {
    tables = {
      start: resolve(POSITIONS.start, dialect),
      middle: resolve(POSITIONS.middle, dialect),
      closing: resolve(POSITIONS.closing, dialect),
      participle: resolve(POSITIONS.participle, dialect),
      end: resolve(POSITIONS.end, dialect),
    };
    cache.set(dialect, tables);
  }
  return tables;
}

const VOWEL = /[aeiou]/;
const PARTICIPLE_END = /^([^aeiou])\1?e[^aeiouy]$/;

function positionOf(latin: string, from: number, to: number, first: boolean): Position {
  if (first) return 'start';
  if (to === latin.length) return 'end';
  if (to === latin.length - 1 && !VOWEL.test(latin[to]!)) return 'closing';
  return PARTICIPLE_END.test(latin.slice(to)) ? 'participle' : 'middle';
}

const NONE: readonly Rule[] = [];

/** ة as it is said before a following word: حياة written hayat. */
const FINAL_TA: Rule = ['ة', 0.7];

/** The readings of `latin[from..to)` in a stem that does (`first`) or does not start there. */
export function rulesAt(
  latin: string,
  from: number,
  to: number,
  first: boolean,
  dialect: Dialect,
): readonly Rule[] {
  const chunk = latin.slice(from, to);
  const rules = tablesFor(dialect)[positionOf(latin, from, to, first)].get(chunk) ?? NONE;
  const ta = !first && chunk === 't' && to === latin.length && 'aei'.includes(latin[from - 1]!);
  return ta ? [...rules, FINAL_TA] : rules;
}
