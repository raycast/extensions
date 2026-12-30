/** Puts every line in a quote block, so the text reads as quoted rather than as part of the page around it. */
export const quote = (text: string): string =>
  text
    .split("\n")
    .map((line) => `> ${line}`)
    .join("\n");
