import { advised, describeZones, idOf, inList, saveShown } from "../ai";
import { itemId, plain } from "../browse";
import { type Choice, type Kind, listMusic } from "../music";
import { withRoonForAI } from "../run";
import { COVER_SIZE } from "../screens";

const MOST = 15;

type Input = {
  /** Use "album" for a classical work, because a track is only one of its movements. "artist" plays all their music shuffled, or their album from its beginning if there is only one. "playlist" and "station" are the user's own playlists and live radio stations. */
  kind: Kind;
  /** A few words of the title and the names of the artists, in their original or English spelling, whatever language the user writes in. For 말러 교향곡 2번 번스타인 this is "Mahler 2 Bernstein". For playlists and stations, words of the name as the user says it, or an empty text to get all of them. */
  query: string;
};

type Result = {
  /** What play-music takes to play exactly this one. */
  id: string;
  title: string;
  /** The artists of an album or track. For the others a number, such as "97 Tracks". */
  subtitle?: string;
};

/** Finds music in Roon, best match first, and lists the zones (rooms) it can play in. The notes say when to ask the user. */
export default async function findMusic({ kind, query }: Input) {
  return advised(() =>
    withRoonForAI(async (roon) => {
      const all = await listMusic(roon, kind, query);
      const told = kind === "album" || kind === "track" ? byArtist(query, all) : byName(query, all);
      // What fits can be far down in what Roon has found.
      const sorted = [...told.fitting, ...all.filter((item) => !told.fitting.includes(item))];
      // With all that read the same as one of these, because the user can ask for the other one.
      const first = new Set(sorted.slice(0, MOST).map(itemId));
      const shown = sorted.filter((item) => first.has(itemId(item)));
      const covered = shown.map((item) => ({
        ...item,
        id: idOf(item),
        cover: item.image && roon.imageUrl(item.image, 256),
        large: item.image && roon.imageUrl(item.image, COVER_SIZE),
        alike: all.filter((other) => itemId(other) === itemId(item)).length,
      }));
      // A second search that finds nothing must not take away what the user may choose from.
      if (all.length) await saveShown(kind, covered);
      const results: Result[] = covered.map(({ id, title, subtitle }) => ({ id, title, subtitle }));
      const { zones, notes } = await describeZones(roon);
      const found = all.length ? notesOn(kind, all, shown, told) : [nothing(kind, query)];
      return { results, zones, notes: [...found, ...notes] };
    }),
  );
}

function notesOn(kind: Kind, all: Choice[], shown: Choice[], { fitting, only, notes: told }: Told) {
  const notes: string[] = [];
  if (all.length > shown.length) {
    notes.push(`These are the first ${shown.length} of ${all.length}. Add a word to see others.`);
  }
  notes.push(...told);
  // Roon shows nothing else of them, so neither could be played.
  const isNamesake = ({ title }: Choice) => all.filter((other) => plain(other.title) === plain(title)).length > 1;
  const namesakes = kind === "playlist" || kind === "station" ? shown.filter(isNamesake) : [];
  const clear = shown.filter((item) => !item.entries && !namesakes.includes(item));
  // Models offer all of them when they read both.
  if (clear.length > 1 && !only) {
    notes.push(
      'If more than one of these fits everything that the user named, call offer-music with the ids of all of those. Do not pick one yourself, and do not ask in words or with another tool, because only its screen shows the covers. Only if the user said that any of them will do, as with "any recording", play the first that fits and offer nothing.',
    );
  }
  if (!only && fitting.some(({ copy }) => copy)) {
    notes.push(
      "Some of these read the same, but are different recordings or editions. If they fit, offer all of those, because the screen shows their covers.",
    );
  }
  if (namesakes.length) {
    notes.push(
      `Several ${kind}s are called ${quoted([...new Set(namesakes.map(({ title }) => title))])}, and nothing tells them apart. Play and offer none of those, but say that the user has to change one of the names in Roon.`,
    );
  }
  const repeated = shown.find(({ entries }) => entries);
  if (repeated) {
    notes.push(
      `Several tracks look like "${repeated.title}", and only the first of them can be played. They can belong to different works, so offer the album instead.`,
    );
  }
  return notes;
}

const quoted = (words: string[]) => inList(words.map((word) => `"${word}"`));
const wordsOf = (text: string): string[] => text.normalize("NFC").match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
const isNumber = (word: string) => /\d/.test(word);
// Names in Korean, Chinese or Japanese can have two letters.
const TELLING = /\p{L}{3}|[\p{Script=Hangul}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]{2}|\d/u;
const SMALL = /^(the|and|for|with|von|der|die|das|und|les|des)$/i;
// "2" is not in "No. 25".
const has = (text = "", word: string) =>
  isNumber(word) ? wordsOf(plain(text)).includes(plain(word)) : plain(text).includes(plain(word));
const shows = ({ title, subtitle }: Choice, word: string) => has(title, word) || has(subtitle, word);

// What the query tells: the results that can fit, and the only one if nothing else can and it shows every word.
type Told = { fitting: Choice[]; only?: Choice; notes: string[] };

// Models ask which performer is meant even when the user has named one.
function byArtist(query: string, all: Choice[]): Told {
  const words = wordsOf(query).filter((word) => TELLING.test(word) && !SMALL.test(word));
  const names = words.filter(
    (word) => !isNumber(word) && all.some(({ title, subtitle }) => !has(title, word) && has(subtitle, word)),
  );
  // A composer can be in the title of one result and among the artists of another.
  const fitting = names.length ? all.filter((item) => names.every((name) => shows(item, name))) : [];
  if (!fitting.length) {
    const unknown = words.filter((word) => !isNumber(word) && !all.some((item) => shows(item, word)));
    if (!unknown.length && !names.length) return { fitting: all, notes: [] };
    const missing = unknown.length ? quoted(unknown) : `${quoted(names)} together`;
    return {
      fitting,
      notes: [
        `None of these shows ${missing}. If that is the performer or the work that the user named, play and offer none of them, but say what there is instead and ask.`,
      ],
    };
  }
  const missing = words.filter((word) => !fitting.some((item) => shows(item, word)));
  const only = fitting.length === 1 && !missing.length && !fitting[0].entries ? fitting[0] : undefined;
  const isPart = fitting.length < Math.min(all.length, MOST);
  const notes: string[] = [];
  if (isPart) {
    const ids = inList(fitting.map(idOf));
    const what = only ? `play ${ids} and do not ask which recording` : "nothing else can fit";
    notes.push(
      `Only ${ids} ${fitting.length > 1 ? "show" : "shows"} ${quoted(names)}. If the user named this performer, ${what}.`,
    );
  }
  if (missing.length) {
    notes.push(
      `None of ${isPart ? "those" : "these"} shows ${quoted(missing)}, so it may be another work or recording. Play or offer it only if you are sure that it is what the user named, otherwise say what there is instead and ask.`,
    );
  }
  return { fitting, only, notes };
}

// "Jazz" also finds "Jazz Piano", but whoever says the whole name of one means that one.
function byName(query: string, all: Choice[]): Told {
  const [only, ...others] = all.filter(({ title }) => plain(title) === plain(query.trim()));
  if (!only || others.length || all.length === 1) return { fitting: all, notes: [] };
  return {
    fitting: [only],
    only,
    notes: [`${idOf(only)} has exactly this name. If the user said it like this, play that one and do not ask.`],
  };
}

function nothing(kind: Kind, query: string) {
  if (kind !== "playlist" && kind !== "station") {
    return "Nothing was found. Search once more with fewer words, such as the work and one surname. If that finds nothing either, play nothing and say so.";
  }
  return query.trim()
    ? `No ${kind} has all these words. An empty query gets all of them.`
    : `The user has no ${kind}s.`;
}
