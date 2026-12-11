import { showToast, Toast } from "@raycast/api";

export const showFailure = async (title: string, error: unknown): Promise<void> => {
  console.error(`${title}:`, error);
  await showToast({
    style: Toast.Style.Failure,
    title,
    message: error instanceof Error ? error.message : String(error),
  });
};

/** `1 note`, `2 notes`. */
export const plural = (count: number, one: string, many = `${one}s`): string => `${count} ${count === 1 ? one : many}`;
