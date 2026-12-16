/** The message from an unknown thrown value, or null if there was none. */
export function getErrorMessage(error: unknown): string | null {
  if (!error) {
    return null;
  }
  return error instanceof Error ? error.message : String(error);
}

/**
 * A failed request, with a second message short enough for a widget card.
 * The full message names the request; a card cuts it off before the useful part.
 */
export class FeedError extends Error {
  constructor(
    message: string,
    readonly shortMessage: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
  }
}

/** The short message if the error has one, otherwise the full one. */
export function getShortErrorMessage(error: unknown): string | null {
  return error instanceof FeedError
    ? error.shortMessage
    : getErrorMessage(error);
}
