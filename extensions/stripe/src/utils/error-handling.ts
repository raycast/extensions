import { showFailureToast } from "@raycast/utils";
import type { Environment } from "@src/types";
import { environmentLabel } from "@src/lib/account-switch";
import { classifyStripeError, PERMISSION_DENIED_MESSAGE } from "@src/lib/key-validation";
import { redactSecrets } from "@src/lib/redact-secrets";

/**
 * Error handling utilities for Stripe operations.
 * Provides consistent error handling and user-friendly error messages.
 */

const parseMessage = (error: unknown, env: Environment): string => {
  // Handle network errors
  if (error instanceof Error && error.message?.includes("fetch")) {
    return "Network error. Check your internet connection.";
  }

  // Handle Stripe API errors
  if (error instanceof Error) {
    const message = error.message;

    if (message?.includes("Invalid API Key")) {
      return `Invalid ${environmentLabel(env)} API key. Please check your configuration.`;
    }

    if (message?.includes("Unauthorized")) {
      return "Authentication failed. Your API key may have been revoked.";
    }

    if (message?.includes("rate limit")) {
      return "Too many requests. Please wait a moment and try again.";
    }

    // Return the original error message if it's user-friendly
    if (message && !message.includes("HTTP")) {
      return message;
    }
  }

  return "Failed to load data from Stripe. Please try again.";
};

/**
 * Parses a Stripe API error and returns a user-friendly message with anything that looks like an API key redacted
 * (see `redactSecrets`), so it is safe for toasts, empty views and the clipboard.
 *
 * @param error - The error to parse
 * @param env - The environment where the error occurred (test/live)
 * @returns User-friendly, key-free error message
 */
export const parseStripeError = (error: unknown, env: Environment): string => redactSecrets(parseMessage(error, env));

/**
 * Handles Stripe errors by showing a failure toast with a user-friendly, key-free message. Only the redacted message
 * reaches the toast (and its "Copy Logs" action), never the original error or its stack.
 *
 * @param error - The error to handle
 * @param context - Description of what operation failed (e.g., "load customers")
 * @param env - The environment, for better error messages
 */
export const handleStripeError = async (error: unknown, context: string, env: Environment): Promise<void> => {
  await showFailureToast(new Error(parseStripeError(error, env)), { title: `Failed to ${context}` });
};

/**
 * Handles a failed Stripe write: a permission error (403, typically a restricted key without write access) gets a
 * message that says so; anything else goes through {@link handleStripeError}.
 */
export const handleMutationError = async (error: unknown, context: string, env: Environment): Promise<void> => {
  if (classifyStripeError(error) === "permission") {
    await showFailureToast(new Error(PERMISSION_DENIED_MESSAGE), { title: `Failed to ${context}` });
    return;
  }
  await handleStripeError(error, context, env);
};
