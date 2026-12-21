export function processVttContent(content: string): string {
  const lines: string[] = [];
  let inCue = false;

  for (const line of content.split(/\r?\n/)) {
    // YouTube puts a single space before some captions. Only an empty line ends the cue.
    if (line === "") {
      inCue = false;
    } else if (/^(?:\d+:)?\d{2}:\d{2}\.\d{3}\s+-->/.test(line)) {
      inCue = true;
    } else if (inCue) {
      const text = line.replace(/<[^>]*>/g, "").trim();
      if (text && text !== lines.at(-1)) lines.push(text);
    }
  }

  return lines.join(" ");
}
