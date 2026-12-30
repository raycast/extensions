import fs from "fs";
import Fuse from "fuse.js";
import { environment } from "@raycast/api";
import type { CharAlias, Character, Dataset } from "@/types";
import { dataSetName, searchResultLimit } from "@/lib/preferences";

const dataset = JSON.parse(fs.readFileSync(`${environment.assetsPath}/${dataSetName}.json`, "utf-8")) as Dataset;

// Create lookup maps for better performance
const characterByCodeMap = new Map(dataset.characters.map((char) => [char.c, char]));
const characterByValueMap = new Map(dataset.characters.map((char) => [char.v, char]));

// We use Fuse.js (https://fusejs.io/) to speed-up the unicode characters search.

/**
 * Returns the unicode character that exactly matches the user query.
 * @param query The user query.
 * @returns The unicode character that exactly matches the user query or null if no match is found.
 *
 * @example
 * getExactChar("A") // { code: 65, value: "A", name: "LATIN CAPITAL LETTER A", aliases: ["A"], old_name: "LATIN CAPITAL LETTER A" }
 * getExactChar("U+1F600") // { code: 128512, value: "😀", name: "GRINNING FACE", aliases: ["grinning"], old_name: "GRINNING FACE" }
 * getExactChar("128512") // { code: 128512, value: "😀", name: "GRINNING FACE", aliases: ["grinning"], old_name: "GRINNING FACE" }
 * getExactChar("0x1F600") // { code: 128512, value: "😀", name: "GRINNING FACE", aliases: ["grinning"], old_name: "GRINNING FACE" }
 * getExactChar("😀") // { code: 128512, value: "😀", name: "GRINNING FACE", aliases: ["grinning"], old_name: "GRINNING FACE" }
 */
function getExactChar(query: string): Character | null {
  if (!query || query.length === 0) {
    return null;
  }
  const dec = parseInt(query, 10);
  const hex = parseInt(query, 16);

  if (!isNaN(dec)) {
    const character = characterByCodeMap.get(dec);
    if (character) {
      return character;
    }
  } else if (!isNaN(hex)) {
    const character = characterByCodeMap.get(hex);
    if (character) {
      return character;
    }
  } else if (
    query.startsWith("\\u") ||
    query.startsWith("\\U") ||
    query.startsWith("U+") ||
    query.startsWith("u+") ||
    query.startsWith("0x")
  ) {
    const hex = parseInt(query.substring(2), 16);
    const character = characterByCodeMap.get(hex);
    return character || null;
  }

  if (query.length === 1) {
    const charCode = query.charCodeAt(0);
    const character = characterByCodeMap.get(charCode);
    if (character) {
      return character;
    }
  }

  const character = characterByValueMap.get(query);
  if (character) {
    return character;
  }
  return null;
}

/**
 * Enhanced character search with multiple strategies
 * @param query The user query
 * @returns Character if found, null otherwise
 */
function getEnhancedChar(query: string): Character | null {
  if (!query || query.length === 0) {
    return null;
  }

  // Try exact character match first
  return getExactChar(query);
}

/**
 * Returns a list of unicode characters that approximately match the user query.
 * @param query The user query.
 * @returns List of unicode characters that approximately match the user query
 */
export function getFilteredDataset(query: string | null, filter: string | null, keywords: CharAlias = {}): Dataset {
  const selectedBlock = filter ? dataset.blocks.find((block) => block.blockName === filter) : null;
  const allCharacters = selectedBlock
    ? dataset.characters.filter(
        (character) =>
          (selectedBlock.startCode <= character.c && selectedBlock.endCode >= character.c) ||
          selectedBlock.extra?.includes(character.c),
      )
    : dataset.characters;

  // No need to run the search when no query is provided.
  if (!query) {
    return {
      selectedBlock: selectedBlock || null,
      blocks: dataset.blocks,
      characters: filter !== null ? allCharacters : allCharacters.slice(0, searchResultLimit),
    };
  }

  const trimmed = query.trim();
  if (!trimmed) {
    const match = characterByValueMap.get(query);
    return {
      selectedBlock: selectedBlock ?? null,
      blocks: dataset.blocks,
      characters: match && allCharacters.includes(match) ? [match] : [],
    };
  }
  const splitQuery = trimmed.split(" ");

  // Enhanced search patterns for better matching
  let fuseSearchPattern = "";

  if (splitQuery.length === 1) {
    const singleQuery = splitQuery[0];
    // For single queries, try multiple search strategies
    fuseSearchPattern = `'${singleQuery} | ${singleQuery}`; // Exact match OR fuzzy match
  } else {
    // For multiple words, require all words to be present
    fuseSearchPattern = splitQuery.map((item) => `'${item}`).join(" ");
  }

  const fuse = new Fuse(allCharacters, {
    keys: [
      { name: "n", weight: 0.6 }, // Name - highest priority
      { name: "a", weight: 0.4 }, // Aliases - high priority
      { name: "o", weight: 0.2 }, // Old name - medium priority
      { name: "nn", weight: 0.1 }, // Number - low priority
    ],
    useExtendedSearch: true,
    includeScore: true,
    threshold: 0.3, // Lower threshold for more flexible matching
    distance: 100, // Allow more distance for fuzzy matching
    minMatchCharLength: 1, // Allow single character matches
  });

  const fuseResults = fuse.search(fuseSearchPattern, { limit: searchResultLimit });
  const characters = fuseResults.map((fuseResult) => ({ ...fuseResult.item, score: fuseResult.score }));

  const keyword = trimmed.toLowerCase();
  for (const [code, words] of Object.entries(keywords)) {
    if (!words.some((word) => word.startsWith(keyword))) continue;
    const match = characterByCodeMap.get(Number(code));
    if (!match || !allCharacters.includes(match)) continue;
    const index = characters.findIndex((c) => c.c === match.c);
    if (index !== -1) characters.splice(index, 1);
    characters.unshift({ ...match, score: -0.5 });
  }

  if (splitQuery.length === 1) {
    const char = getEnhancedChar(splitQuery[0]);
    if (char) {
      const findItemIndex = characters.findIndex((c) => c.c === char.c);
      if (findItemIndex > -1) {
        // remove the item at findItemIndex from characters
        characters.splice(findItemIndex, 1);
      }

      characters.unshift({
        ...char,
        score: -1,
      });
    }
  }

  return {
    selectedBlock: selectedBlock || null,
    blocks: dataset.blocks,
    characters: characters,
  };
}
