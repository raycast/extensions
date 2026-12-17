export class InvalidPathError extends Error {
  constructor(readonly path: string) {
    super(`No Tailscale CLI at ${path}`);
  }
}

export class NotInstalledError extends Error {
  constructor() {
    super("Tailscale isn’t installed");
  }
}

export class NotRunningError extends Error {
  constructor() {
    super("Tailscale isn’t running");
  }
}

export class NotConnectedError extends Error {
  constructor() {
    super("Not connected to a tailnet");
  }
}

export class BufferTooSmallError extends Error {
  constructor() {
    super("Tailscale’s response was larger than the buffer size");
  }
}

export class TimedOutError extends Error {
  constructor(options?: ErrorOptions) {
    super("Tailscale didn’t respond in time", options);
  }
}

export function isSetupError(error: unknown): boolean {
  return (
    error instanceof InvalidPathError ||
    error instanceof NotInstalledError ||
    error instanceof NotRunningError ||
    error instanceof NotConnectedError
  );
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function firstLine(text: string): string {
  return text.split("\n")[0];
}
