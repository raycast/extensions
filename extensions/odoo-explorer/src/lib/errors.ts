export type OdooErrorKind =
  | "network"
  | "timeout"
  | "auth"
  | "forbidden"
  | "not_found"
  | "plan_restricted"
  | "validation"
  | "insecure_url"
  | "redirect"
  | "server"
  | "unknown";

import { escapeMarkdown, stripHtml, truncate } from "./format";

export interface OdooErrorOptions {
  hint?: string;
  model?: string;
  status?: number;
  rpcName?: string;
  recordId?: number;
  cause?: unknown;
}

export class OdooError extends Error {
  readonly kind: OdooErrorKind;
  readonly hint?: string;
  readonly model?: string;
  readonly status?: number;
  readonly rpcName?: string;
  readonly recordId?: number;

  constructor(kind: OdooErrorKind, message: string, options: OdooErrorOptions = {}) {
    super(message);
    this.name = "OdooError";
    this.kind = kind;
    this.hint = options.hint;
    this.model = options.model;
    this.status = options.status;
    this.rpcName = options.rpcName;
    this.recordId = options.recordId;
  }
}

export const MAX_ERROR_MESSAGE_LENGTH = 300;

export function cleanServerMessage(raw: string, maxLength = MAX_ERROR_MESSAGE_LENGTH): string {
  const cleaned = stripHtml(raw).replace(/\s+/g, " ").trim();
  return truncate(cleaned, maxLength);
}

function displayMessage(message: string): string {
  const cleaned = cleanServerMessage(message);
  return cleaned ? escapeMarkdown(cleaned) : "Odoo returned an error.";
}

export function isAbortError(error: unknown): boolean {
  return (
    (error instanceof Error && error.name === "AbortError") ||
    (typeof error === "object" && error !== null && (error as { name?: string }).name === "AbortError")
  );
}

export function asOdooError(error: unknown, model?: string): OdooError {
  if (error instanceof OdooError) {
    return error;
  }
  if (isAbortError(error)) {
    return new OdooError("unknown", "Request was cancelled", { model, cause: error });
  }
  if (error instanceof Error) {
    const message = error.message || "Unknown error";
    if (error.name === "InsecureUrlError") {
      return new OdooError("insecure_url", message, { model, cause: error });
    }
    if (message.includes("ENOTFOUND") || message.includes("ECONNREFUSED") || message.includes("fetch failed")) {
      return new OdooError("network", message, { model, cause: error });
    }
    if (message.includes("aborted") || message.includes("timeout")) {
      return new OdooError("timeout", message, { model, cause: error });
    }
    return new OdooError("unknown", message, { model, cause: error });
  }
  return new OdooError("unknown", String(error), { model, cause: error });
}

export function classifyStatus(status: number, message: string, rpcName?: string): OdooErrorKind {
  const lower = `${message} ${rpcName ?? ""}`.toLowerCase();
  if (status === 401) {
    return "auth";
  }
  if (lower.includes("plan") && (lower.includes("subscription") || lower.includes("not available"))) {
    return "plan_restricted";
  }
  if (status === 403 || lower.includes("accesserror")) {
    return "forbidden";
  }
  if (
    status === 404 ||
    lower.includes("missingerror") ||
    lower.includes("doesn't exist") ||
    lower.includes("does not exist")
  ) {
    return "not_found";
  }
  if (status === 400 || status === 422) {
    if (lower.includes("validationerror") || lower.includes("usererror") || lower.includes("invalid")) {
      return "validation";
    }
    return "validation";
  }
  if (status >= 500) {
    return "server";
  }
  return "unknown";
}

export function errorFromRpcName(
  rpcName: string | undefined,
  message: string,
  status?: number,
  model?: string,
): OdooError {
  const name = rpcName ?? "";
  const lower = `${message} ${name}`.toLowerCase();
  let kind: OdooErrorKind;
  if (name.includes("AccessError") || lower.includes("accesserror")) {
    kind = "forbidden";
  } else if (lower.includes("plan") && (lower.includes("subscription") || lower.includes("not available"))) {
    kind = "plan_restricted";
  } else if (
    name.includes("MissingError") ||
    lower.includes("missingerror") ||
    lower.includes("doesn't exist") ||
    lower.includes("does not exist")
  ) {
    kind = "not_found";
  } else if (
    name.includes("ValidationError") ||
    name.includes("UserError") ||
    lower.includes("validationerror") ||
    lower.includes("usererror")
  ) {
    kind = "validation";
  } else if (status) {
    kind = classifyStatus(status, message, name);
  } else {
    kind = "server";
  }
  return new OdooError(kind, message, { model, status, rpcName: name });
}

export function toUserMessage(
  error: unknown,
  context: { model?: string; notInstalledHint?: string } = {},
): { title: string; message: string } {
  const err = asOdooError(error, context.model);
  const message = err.message || "Unknown error";
  const safeMessage = displayMessage(message);
  const modelHint = context.model
    ? `Model "${context.model}" was not found.${context.notInstalledHint ? ` ${context.notInstalledHint}` : ""}`
    : undefined;

  switch (err.kind) {
    case "network":
      return {
        title: "Connection Error",
        message: "Cannot reach the Odoo server. Check the instance URL and your internet connection.",
      };
    case "timeout":
      return {
        title: "Request Timed Out",
        message: "The Odoo server did not respond in time. Try again or check the server status.",
      };
    case "auth":
      return {
        title: "Authentication Failed",
        message:
          "Invalid credentials or API key. Check the profile login and API key in Odoo Explorer Configuration → Manage Profiles.",
      };
    case "forbidden":
      return {
        title: "Access Denied",
        message: "Your Odoo user does not have permission to read this data. Check your access rights.",
      };
    case "not_found":
      if (err.recordId !== undefined) {
        return {
          title: "Record Not Found",
          message: `Record ${err.recordId} was deleted or is not accessible with this user's access rights. Go back to the list and refresh.`,
        };
      }
      return {
        title: "Not Found",
        message: modelHint ?? safeMessage,
      };
    case "plan_restricted":
      return {
        title: "External API Not Available",
        message:
          "External API access on Odoo Online requires a Custom plan. Self-hosted Odoo is not affected by this restriction.",
      };
    case "validation":
      return {
        title: "Invalid Request",
        message: safeMessage,
      };
    case "insecure_url":
      return {
        title: "Insecure Connection",
        message: safeMessage,
      };
    case "redirect":
      return {
        title: "Redirect Blocked",
        message: safeMessage,
      };
    case "server":
      return {
        title: "Odoo Server Error",
        message: safeMessage,
      };
    default:
      return {
        title: "Unexpected Error",
        message: safeMessage,
      };
  }
}
