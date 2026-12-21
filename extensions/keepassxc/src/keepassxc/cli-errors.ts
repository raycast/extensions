import { showToast, Toast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";

/** Short messages of the known CLI errors, by a part of their message */
const KNOWN_ERRORS: Record<string, string> = {
  ENOENT: "KeePassXC not found",
  "Invalid credentials": "Invalid Credentials",
  "Failed to open database file": "Database not found",
  "Not a KeePass database": "Invalid Database",
  "Failed to load key file": "Key file not found",
  "Could not create entry with path": "Entry already exists",
  "Invalid password generator": "Invalid generator options",
};

/**
 * Finds the short message of a known CLI error
 *
 * @param error - The error, whose `message` is the CLI's output, in English
 * @returns The short message, or `undefined` if the error isn't known
 */
const getKnownErrorMessage = (error: { message: string }): string | undefined =>
  Object.entries(KNOWN_ERRORS).find(([cliMessage]) => error.message.includes(cliMessage))?.[1];

/**
 * Converts a CLI error into a human-readable message
 *
 * @param error - The error, whose `message` is the CLI's output, in English
 * @returns A short message for the known errors, or the last line of the message
 */
const getKeepassxcCliErrorMessage = (error: { message: string }): string => {
  const lines = error.message.trim().split("\n");
  return getKnownErrorMessage(error) ?? lines[lines.length - 1];
};

/**
 * Shows a failure toast for a CLI error: its short message if it is known, otherwise
 * the error with the action to copy the logs or report it
 *
 * @param error - The error, whose `message` is the CLI's output
 * @param title - The title of the toast (e.g. the name of the database)
 */
const showToastKeepassxcCliErrors = (error: Error, title: string = "Error"): void => {
  const known = getKnownErrorMessage(error);
  if (known) showToast(Toast.Style.Failure, title, known);
  else showFailureToast(error, { title, message: getKeepassxcCliErrorMessage(error) });
};

export { getKeepassxcCliErrorMessage, showToastKeepassxcCliErrors };
