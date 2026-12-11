import * as cheerio from "cheerio";
import { ReferenceSearchResult, BiblePassage, Verse } from "./types";

export async function search(query: string, version: string, signal?: AbortSignal): Promise<ReferenceSearchResult> {
  const url = createSearchUrl(query, version);
  const result = await fetch(url, { headers: { accept: "text/html" }, signal });
  if (!result.ok) {
    throw new Error(`BibleGateway returned ${result.status} ${result.statusText}`);
  }
  const { passages, copyright } = parsePassagesFromHtml(await result.text());
  url.searchParams.delete("interface");
  // Stored as a string: results are cached as JSON, which would turn a URL object into a string anyway
  return { version, passages, copyright, url: url.toString() };
}

function parsePassagesFromHtml(html: string) {
  const $ = cheerio.load(html);
  const copyright = $(".publisher-info-bottom p").first().text();
  // BibleGateway nests each subsequent `.passage-table` inside the previous one, so selecting
  // by `.passage-table` would merge later passages into earlier ones. Each `.passage-col`
  // contains exactly one passage.
  const passages: BiblePassage[] = $(".passage-col")
    .map((_, passageEl) => {
      const reference = $(".bcv", passageEl).first().text().trim();
      let lastVerse = NaN;
      let lastChapter = NaN;
      const verses = $("p .text", passageEl)
        .map((_, textClassEl): Verse => {
          const chapterEl = $("span.chapternum", textClassEl);
          const verseEl = $("sup.versenum", textClassEl);

          // Each verse element has a class like "Deut-17-15" (book-chapter-verse),
          // which is the most reliable source for the chapter and verse numbers.
          const location = parseVerseClass($(textClassEl).attr("class"));

          let chapter: number;
          let verse: number;
          if (location) {
            ({ chapter, verse } = location);
          } else {
            // Fallback: chapter is only shown at the start of a new chapter (and only for
            // some versions), and verse number is missing for e.g. poetry continuation
            // lines or the first verse of a chapter.
            chapter = parseInt(chapterEl.text());
            if (chapter) lastVerse = 1; // reset verse number for new chapter
            chapter = chapter || lastChapter;
            verse = parseInt(verseEl.text()) || lastVerse;
          }
          lastChapter = chapter;
          lastVerse = verse;

          // Remove everything that is not part of the verse text before getting the text
          chapterEl.remove();
          verseEl.remove();
          $("sup", textClassEl).remove();

          const text = $(textClassEl).text().trim();
          return { chapter, verse, text };
        })
        .toArray();

      // The `verses` array might have multiple entries that belong to the same verse.
      // We need to combine consecutive verse entries that have the same chapter and verse number.
      const combinedVerses: Verse[] = [];
      for (const verse of verses) {
        const lastCombinedVerse = combinedVerses[combinedVerses.length - 1];
        if (
          lastCombinedVerse &&
          lastCombinedVerse.chapter === verse.chapter &&
          lastCombinedVerse.verse === verse.verse
        ) {
          lastCombinedVerse.text += ` ${verse.text}`;
        } else {
          combinedVerses.push(verse);
        }
      }

      return { verses: combinedVerses, reference };
    })
    .toArray();
  // Deduplicate passages by reference
  const seen = new Set<string>();
  const uniquePassages = passages.filter((p) => !seen.has(p.reference) && seen.add(p.reference));
  return { passages: uniquePassages, copyright };
}

function parseVerseClass(className: string | undefined): { chapter: number; verse: number } | undefined {
  for (const cls of className?.split(/\s+/) ?? []) {
    const match = cls.match(/^\w+-(\d+)-(\d+)$/);
    if (match) return { chapter: parseInt(match[1]), verse: parseInt(match[2]) };
  }
  return undefined;
}

function createSearchUrl(query: string, version: string): URL {
  const url = new URL("https://www.biblegateway.com/passage/");
  // print version loads twice as fast!
  url.search = new URLSearchParams({ search: query, version, interface: "print" }).toString();
  return url;
}
