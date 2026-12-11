const FENCE = /^\s*(`{3,}|~{3,})(.*)$/;

/**
 * Tracks fenced code blocks line by line. The returned function, called on each line in order,
 * says whether that line is a fence or inside one. A fence closes only on the same character,
 * at least as long as the opening run, with nothing after it, so a ```` block can hold ``` examples.
 */
export function fenceTracker(): (line: string) => boolean {
  let open: { char: string; length: number } | undefined;
  return (line) => {
    const match = line.match(FENCE);
    if (open) {
      if (match && match[1][0] === open.char && match[1].length >= open.length && match[2].trim() === "") {
        open = undefined;
      }
      return true;
    }
    // A backtick fence's info string can't contain backticks (that's inline code).
    if (match && !(match[1][0] === "`" && match[2].includes("`"))) {
      open = { char: match[1][0], length: match[1].length };
      return true;
    }
    return false;
  };
}
