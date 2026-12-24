export const SERVER_UPDATE_TITLE = "Update your OpenTodo server";

export class ServerUpdateRequiredError extends Error {
  constructor() {
    super(`${SERVER_UPDATE_TITLE} to the latest version, then refresh.`);
    this.name = "ServerUpdateRequiredError";
  }
}

export interface OpenTodoErrorBody {
  error?: {
    code?: string;
    message?: string;
    field?: string;
    body_version?: string;
  };
}

export class OpenTodoApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly field?: string;
  readonly bodyVersion?: string;
  readonly retryAfterSeconds?: number;

  constructor(params: {
    status: number;
    code: string;
    message: string;
    field?: string;
    bodyVersion?: string;
    retryAfterSeconds?: number;
  }) {
    super(params.message);
    this.name = "OpenTodoApiError";
    this.status = params.status;
    this.code = params.code;
    this.field = params.field;
    this.bodyVersion = params.bodyVersion;
    this.retryAfterSeconds = params.retryAfterSeconds;
  }

  isUnauthorized(): boolean {
    return (
      this.status === 401 ||
      this.code === "unauthorized" ||
      this.code === "demo_expired"
    );
  }

  isTokenRestricted(): boolean {
    return this.status === 403 && this.code === "token_restricted";
  }

  isInsufficientScope(): boolean {
    return this.status === 403 && this.code === "insufficient_scope";
  }

  isEncryptionBlocked(): boolean {
    return this.status === 409 && this.code === "encryption_enabled";
  }

  isBodyChanged(): boolean {
    return this.status === 409 && this.code === "body_changed";
  }

  isNotFound(): boolean {
    return this.status === 404 || this.code === "not_found";
  }

  isRateLimited(): boolean {
    return this.status === 429 || this.status === 503;
  }

  userFriendlyMessage(): string {
    if (this.isUnauthorized()) {
      return "Authentication failed. Check your OpenTodo API token in Extension Preferences.";
    }
    if (this.isTokenRestricted()) {
      return "This action is restricted by your workspace-scoped API token (otw_…).";
    }
    if (this.isInsufficientScope()) {
      return "This action needs additional permissions. Check the token scope in OpenTodo Settings.";
    }
    if (this.isEncryptionBlocked()) {
      return "This account has End-to-End Encryption enabled, which blocks this server-side text operation.";
    }
    if (this.isBodyChanged()) {
      return "The note changed on another device. Refresh and try saving again.";
    }
    if (this.code === "too_many_objectives") {
      return "OpenTodo allows at most 5 open objectives per period. Complete or remove one first.";
    }
    if (this.field) {
      return `${this.message} (${this.field})`;
    }
    return this.message || `OpenTodo request failed (HTTP ${this.status})`;
  }
}

export function isOpenTodoApiError(err: unknown): err is OpenTodoApiError {
  return err instanceof OpenTodoApiError;
}

export function formatErrorMessage(err: unknown): string {
  if (isOpenTodoApiError(err)) {
    return err.userFriendlyMessage();
  }
  if (err instanceof Error) {
    if (err.name === "TimeoutError" || err.name === "AbortError") {
      return "OpenTodo server timed out. Check your server URL and network connection.";
    }
    return err.message;
  }
  return String(err);
}
