/**
 * Extracts a human-readable message from an error response body.
 *
 * The API answers with Laravel-shaped bodies, e.g.
 * `{ "message": "...", "errors": { "field": ["...", "..."] } }`.
 *
 * @returns the messages of the first field in `errors` (joined by "; "), else the top-level `message`, else `undefined`.
 */
export function parseErrorMessage(body: unknown): string | undefined {
  if (typeof body !== "object" || body === null) {
    return undefined;
  }

  const { errors, message } = body as { errors?: unknown; message?: unknown };

  if (typeof errors === "object" && errors !== null && !Array.isArray(errors)) {
    const [firstField] = Object.values(errors) as unknown[];

    if (Array.isArray(firstField)) {
      const messages = firstField.filter((item): item is string => typeof item === "string" && item.trim() !== "");

      if (messages.length > 0) {
        return messages.join("; ");
      }
    }
  }

  return typeof message === "string" && message.trim() !== "" ? message : undefined;
}

class AddyError extends Error {
  public readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export default AddyError;
