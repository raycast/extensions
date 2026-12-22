import { LocalStorage } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";

/**
 * Reads a JSON value from `LocalStorage`
 *
 * @param key - The key of the value
 * @param fallback - The value returned if the key isn't stored or can't be read
 * @returns The stored value, or the fallback
 */
const readJson = <T>(key: string, fallback: T): Promise<T> =>
  LocalStorage.getItem<string>(key).then((value) => {
    try {
      return value === undefined ? fallback : JSON.parse(value);
    } catch {
      return fallback;
    }
  });

/**
 * Shows a failure toast for an error of `LocalStorage`, with the action to copy
 * the logs or report the error
 *
 * @param error - The error
 */
const showStorageError = (error: unknown): void => {
  showFailureToast(error, { title: "Couldn't Access Local Storage" });
};

export { readJson, showStorageError };
