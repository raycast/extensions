import { showFailureToast } from "@raycast/utils";

/** Raycast's own failure toast (the error as its message, with its action to report or copy it), under `title`. */
export const showFailure = async (title: string, error: unknown): Promise<void> => {
  console.error(`${title}:`, error);
  await showFailureToast(error, { title });
};

/** `1 note`, `2 notes`. */
export const plural = (count: number, one: string, many = `${one}s`): string => `${count} ${count === 1 ? one : many}`;
