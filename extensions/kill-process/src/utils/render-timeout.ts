/**
 * Raycast gives its window 5 seconds to acknowledge every request an extension makes,
 * including each render. When the machine is busy, or the window is hidden, the answer can
 * arrive late. Raycast then rejects a promise that lives inside its own renderer, where no
 * extension code can catch it, and the resulting unhandled rejection ends the command with
 * "Something went wrong" (`Request timeout after 5000ms`).
 *
 * This command re-renders the whole list on every refresh, so a render that was answered
 * late costs nothing: the next refresh sends the current state again. Those rejections are
 * therefore dropped instead of being allowed to end the command. Everything else still
 * reaches Raycast's own handler.
 *
 * Two limits, both accepted on purpose:
 * - The rejection carries no hint of which request timed out, so this drops the timeout of
 *   any Raycast request that nothing awaits with a handler, not only of renders. Code that
 *   must go on after such a request (a toast in front of a kill, say) has to catch the
 *   timeout itself; an async function that lets it through simply stops there.
 * - With auto-refresh turned off (interval 0) there is no next refresh. If Raycast really
 *   lost the render rather than applying it late, the list stays as it was until the user
 *   runs Reload or changes the search.
 */
const REQUEST_TIMEOUT = /^Request timeout after \d+ms$/;
const INSTALLED = Symbol.for("kill-process.ignore-request-timeouts");

type Emitter = {
  emit: (event: string | symbol, ...args: unknown[]) => boolean;
  [INSTALLED]?: boolean;
};

export function isRequestTimeout(reason: unknown): boolean {
  if (typeof reason !== "object" || reason === null) {
    return false;
  }
  const { message } = reason as { message?: unknown };
  return typeof message === "string" && REQUEST_TIMEOUT.test(message);
}

export function ignoreRequestTimeouts(target: Emitter = process as unknown as Emitter): void {
  if (target[INSTALLED]) {
    return;
  }
  target[INSTALLED] = true;

  const emit = target.emit;
  target.emit = function (this: unknown, event: string | symbol, ...args: unknown[]): boolean {
    if (event === "unhandledRejection" && isRequestTimeout(args[0])) {
      console.warn("Raycast answered a request late; waiting for the next refresh.");
      return true;
    }
    return emit.call(this, event, ...args);
  };
}
