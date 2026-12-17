/**
 * Buzz 1.x ignores a status whose text is longer than this or spans more than
 * one line (`validStatusText` in block/buzz-app), while the relay stores it all
 * the same. Publishing one would therefore report success and show nobody
 * anything. Measured as Buzz measures it, in UTF-16 units: `string.length`.
 */
const STATUS_TEXT_LIMIT = 100;

/** Why Buzz would not show this status text, or undefined when it would. */
export function statusTextProblem(text: string): string | undefined {
  if (text.length <= STATUS_TEXT_LIMIT && !/[\r\n]/.test(text)) return undefined;
  return `Keep your status to one line of ${STATUS_TEXT_LIMIT} characters or fewer`;
}

/** Why a status that would already be over is refused. */
export const PAST_EXPIRY = "Choose a time in the future";
