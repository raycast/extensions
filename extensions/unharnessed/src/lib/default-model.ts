import { LocalStorage } from "@raycast/api";

const KEY = "default-model";

/**
 * The model runs use when none is chosen, as `provider/id`, set with the Set Default Model command.
 * Undefined means Unharnessed's own default. Kept in LocalStorage: Raycast preferences can't list
 * models that are only known at run time.
 */
export async function getDefaultModel(): Promise<string | undefined> {
  const value = await LocalStorage.getItem<string>(KEY);
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

/** Sets the default model; undefined goes back to Unharnessed's own default. */
export async function setDefaultModel(value: string | undefined): Promise<void> {
  if (value?.trim()) await LocalStorage.setItem(KEY, value.trim());
  else await LocalStorage.removeItem(KEY);
}
