import expand from "emmet";

/** Path from the end of the pasted HTML to the edit point, in key presses. */
export interface CursorMove {
  up: number;
  left: number;
  select: number;
}

export interface Expansion {
  html: string;
  cursor?: CursorMove;
}

// Private Use Area characters mark the edit points until their position is known.
const FIELD = /\uE000([^\uE000\uE001]*)\uE001/g;

const segmenter = new Intl.Segmenter();
const countCharacters = (text: string) => [...segmenter.segment(text)].length;
const removeMarkers = (text: string) => text.replace(FIELD, "$1");

export function expandAbbreviation(abbreviation: string, indent: string, maxRepeat: number): Expansion {
  const marked = expand(abbreviation, {
    maxRepeat, // Very large repeats such as "div*100000" would block the command for seconds.
    options: {
      "output.indent": indent,
      "output.field": (_index, placeholder) => `\uE000${placeholder}\uE001`,
    },
  });
  const html = removeMarkers(marked);
  // Abbreviations such as "()" or "{}" are valid for Emmet but produce nothing to paste.
  if (html.trim() === "") throw new Error("The abbreviation produces no HTML");

  // Prefer empty edit points over prefilled ones such as "device-width" in the "!" snippet.
  const fields = [...marked.matchAll(FIELD)];
  const field = fields.find((match) => match[1] === "") ?? fields[0];
  if (!field) return { html };

  const linesAfter = removeMarkers(marked.slice(field.index + field[0].length)).split("\n");
  return {
    html,
    cursor: { up: linesAfter.length - 1, left: countCharacters(linesAfter[0]), select: countCharacters(field[1]) },
  };
}
