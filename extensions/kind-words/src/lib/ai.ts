/**
 * Rules shared by every AI request in the extension. They restate docs/voice.md for a model:
 * keep the sender's facts, add nothing, and avoid the sentence shapes that read as machine-written.
 */
export const VOICE_RULES = [
  "Keep every fact the sender wrote. Do not add facts, feelings, praise or adjectives they didn't write.",
  "Don't describe how the reader feels, what they've been through, or who they are as a person.",
  "Plain words, the way a thoughtful coworker types in Slack. One to three short sentences.",
  "No em dashes. No exclamation marks. No emoji. No lists of three.",
  'No "not just X but Y", no "it\'s not X, it\'s Y", no closing line that sums up or grades the message.',
  "No intensifiers like genuinely, truly, deeply, incredibly, really, so much.",
  "No comparisons with other people.",
];

export function rewritePrompt(note: string): string {
  return [
    "Rewrite this short note so it reads naturally and is grammatically correct. Change as little as possible.",
    "",
    "Rules:",
    ...VOICE_RULES.map((rule) => `- ${rule}`),
    "- Keep the recipient's name and the greeting if there is one.",
    "- Keep it the same length or shorter.",
    "",
    "Return only the rewritten note, with no quotes or commentary.",
    "",
    "Note:",
    note,
  ].join("\n");
}

/** Models sometimes wrap the answer in quotes or add a label; strip those so the note can be sent as-is. */
export function cleanAIOutput(output: string): string {
  return output
    .trim()
    .replace(/^(note|rewritten note):\s*/i, "")
    .replace(/^"([^"]*)"$/s, "$1")
    .replace(/^“([^“”]*)”$/s, "$1")
    .replace(/([.,;:?!])\s*—\s*/g, "$1 ")
    .replace(/\s*—\s*/g, ", ")
    .trim();
}
