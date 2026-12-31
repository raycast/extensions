import { Data } from "effect";
import { ERROR_CODES } from "teak-sdk";

/**
 * The SDK's codes, and the extension's own: no local API running, a file that
 * can't be read, a folder name that is taken (the API's CONFLICT on create), a
 * browser sign-in that has expired or was disconnected, and one that changed
 * accounts while a request was on its way.
 */
const KNOWN_ERROR_CODES = [
  ...ERROR_CODES,
  "ACCOUNT_CHANGED",
  "DEV_API_UNAVAILABLE",
  "FILE_UNREADABLE",
  "FOLDER_EXISTS",
  "SIGN_IN_REQUIRED",
] as const;

export type RaycastApiErrorCode = (typeof KNOWN_ERROR_CODES)[number];

const isKnownErrorCode = (
  value: string | undefined,
): value is RaycastApiErrorCode =>
  Boolean(value) && KNOWN_ERROR_CODES.includes(value as RaycastApiErrorCode);

const getErrorMessage = (code: RaycastApiErrorCode): string => {
  switch (code) {
    case "INVALID_API_KEY":
    case "UNAUTHORIZED":
    case "SIGN_IN_REQUIRED":
      return "Your Teak sign-in has expired or was disconnected. Sign in again to continue.";
    case "ACCOUNT_CHANGED":
      return "Your Teak account changed, so this stopped. Try again to use the new one.";
    case "CARD_LIMIT_REACHED":
      return "Your free plan is full. Upgrade to Pro in Teak to save more cards.";
    case "RATE_LIMITED":
      return "Too many requests right now. Please wait a moment and try again.";
    case "NETWORK_ERROR":
      return "Unable to reach Teak. Check your internet connection and try again.";
    case "CONFIG_ERROR":
      return "Teak API is missing required configuration.";
    case "DEV_API_UNAVAILABLE":
      return "Local Teak API is not running.";
    case "FILE_UNREADABLE":
      return "A file couldn't be read. It may have been moved or deleted.";
    case "NOT_FOUND":
      return "Teak could not find the requested resource.";
    case "INVALID_INPUT":
    case "BAD_REQUEST":
      return "The request could not be processed. Please check your input and try again.";
    case "FOLDER_EXISTS":
      return "A folder with this name already exists. Pick another name.";
    case "FOLDER_LIMIT":
      return "That card is already in the most folders a card can be in.";
    case "SMART_FOLDER":
      return "Smart folders show the cards their search finds. Cards can't be added to one.";
    case "TAG_EXISTS":
      return "A tag with that name already exists. Merge into it instead.";
    case "TAG_OPERATION_RUNNING":
      return "Another tag change is still running. Try again in a moment.";
    case "METHOD_NOT_ALLOWED":
      return "This command is temporarily unavailable. Please update the extension and retry.";
    case "INTERNAL_ERROR":
    case "REQUEST_FAILED":
      return "Teak is temporarily unavailable. Please try again shortly.";
    default:
      return "Request failed. Please try again.";
  }
};

export const toErrorCode = (
  payloadCode: string | undefined,
  fallback: RaycastApiErrorCode,
): RaycastApiErrorCode =>
  isKnownErrorCode(payloadCode) ? payloadCode : fallback;

export class RaycastApiError extends Data.TaggedError("RaycastApiError")<{
  readonly code: RaycastApiErrorCode;
  readonly message: string;
  readonly status?: number;
}> {
  override readonly name = "RaycastApiError";

  constructor(code: RaycastApiErrorCode, status?: number) {
    super({
      code,
      message: getErrorMessage(code),
      ...(status === undefined ? {} : { status }),
    });
  }
}

export const getUserFacingErrorMessage = (error: unknown): string => {
  if (error instanceof RaycastApiError) {
    return error.message;
  }

  if (error instanceof Error && error.message.trim()) {
    return error.message;
  }

  return getErrorMessage("REQUEST_FAILED");
};

export const getRecoveryHint = (error: unknown): string | null => {
  if (!(error instanceof RaycastApiError)) {
    return null;
  }

  switch (error.code) {
    case "INVALID_API_KEY":
    case "UNAUTHORIZED":
    case "SIGN_IN_REQUIRED":
      return "Open a Teak command and sign in with your browser.";
    case "RATE_LIMITED":
      return "Wait a few seconds, then retry.";
    case "NETWORK_ERROR":
      return "Check network connectivity, then retry.";
    case "CONFIG_ERROR":
      return "For local development, run bun run dev raycast or set TEAK_DEV_API_URL to a running local API.";
    case "DEV_API_UNAVAILABLE":
      return "Run bun run dev raycast from the Teak repo, or set TEAK_DEV_API_URL to a running local API.";
    case "NOT_FOUND":
      return "Check your sign-in, API URL, and network connection, then retry.";
    default:
      return null;
  }
};
