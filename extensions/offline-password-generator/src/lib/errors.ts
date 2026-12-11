import { type FailureKind } from "./types";

const FAILURE_MESSAGES: Record<FailureKind, string> = {
  generate: "Could not generate a password.",
  save: "Could not save settings.",
  copy: "Could not copy the password.",
  paste: "Could not paste the password.",
  load: "Could not read saved settings.",
};

export function failureMessage(kind: FailureKind): string {
  return FAILURE_MESSAGES[kind];
}

export class PersistenceError extends Error {
  constructor() {
    super(failureMessage("save"));
    this.name = "PersistenceError";
  }
}
