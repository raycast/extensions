/**
 * Keeps plain text literal in Raycast Markdown. Opening brackets and parentheses are left alone on purpose:
 * Raycast reads `\(…\)` and `\[…\]` as LaTeX, and escaping `]` is enough to prevent links.
 */
export const escapeMarkdown = (text: string): string => text.replace(/[\\`*_\]#+\-.!|<>~$]/g, "\\$&");
