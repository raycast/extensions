import { DENON_INPUT_OPTIONS, DenonInput } from "./format";

const FAVORITE_INPUTS_STORAGE_KEY = "favorite-inputs";

type InputOption = (typeof DENON_INPUT_OPTIONS)[number];

function isDenonInput(value: unknown): value is DenonInput {
  return (
    typeof value === "string" &&
    DENON_INPUT_OPTIONS.some((input) => input.value === value)
  );
}

export function parseFavoriteInputs(raw: string | undefined): DenonInput[] {
  if (!raw) {
    return [];
  }

  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }

    return DENON_INPUT_OPTIONS.map((input) => input.value).filter((value) =>
      parsed.includes(value),
    );
  } catch {
    return [];
  }
}

export function stringifyFavoriteInputs(inputs: DenonInput[]): string {
  const inputSet = new Set(inputs.filter(isDenonInput));
  return JSON.stringify(
    DENON_INPUT_OPTIONS.map((input) => input.value).filter((value) =>
      inputSet.has(value),
    ),
  );
}

export function toggleFavoriteInput(
  favorites: DenonInput[],
  input: DenonInput,
): DenonInput[] {
  if (favorites.includes(input)) {
    return favorites.filter((favorite) => favorite !== input);
  }

  return parseFavoriteInputs(stringifyFavoriteInputs([...favorites, input]));
}

export function filterFavoriteInputOptions(
  inputOptions: readonly InputOption[],
  favorites: DenonInput[],
): InputOption[] {
  const favoriteSet = new Set(favorites);
  return inputOptions.filter((input) => favoriteSet.has(input.value));
}

export async function getFavoriteInputs(): Promise<DenonInput[]> {
  const { LocalStorage } = await import("@raycast/api");
  return parseFavoriteInputs(
    await LocalStorage.getItem<string>(FAVORITE_INPUTS_STORAGE_KEY),
  );
}

export async function setFavoriteInputs(inputs: DenonInput[]): Promise<void> {
  const { LocalStorage } = await import("@raycast/api");
  await LocalStorage.setItem(
    FAVORITE_INPUTS_STORAGE_KEY,
    stringifyFavoriteInputs(inputs),
  );
}
