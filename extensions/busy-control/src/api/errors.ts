export type BusyErrorKind =
  | "config"
  | "password"
  | "offline"
  | "timeout"
  | "auth"
  | "not-found"
  | "conflict"
  | "unsupported"
  | "invalid-response"
  | "invalid-input"
  | "http";

const TITLES: Record<BusyErrorKind, string> = {
  config: "Check Device Address",
  password: "Check Device Password",
  offline: "BUSY Bar Is Offline",
  timeout: "BUSY Bar Did Not Respond",
  auth: "Password Rejected",
  "not-found": "Not Found",
  conflict: "BUSY Bar Is Occupied",
  unsupported: "Not Supported by This Firmware",
  "invalid-response": "Unexpected Response",
  "invalid-input": "Check Your Input",
  http: "BUSY Bar Returned an Error",
};

export class BusyError extends Error {
  readonly kind: BusyErrorKind;
  readonly status?: number;

  constructor(kind: BusyErrorKind, message: string, status?: number) {
    super(message);
    this.name = "BusyError";
    this.kind = kind;
    this.status = status;
  }

  get title(): string {
    return TITLES[this.kind];
  }

  get needsPreferences(): boolean {
    return this.kind === "auth" || this.kind === "config" || this.kind === "password";
  }
}

export function toBusyError(error: unknown): BusyError {
  if (error instanceof BusyError) return error;
  return new BusyError("http", error instanceof Error ? error.message : String(error));
}
