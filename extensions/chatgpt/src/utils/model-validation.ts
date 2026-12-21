export function validateTemperature(value: string | undefined) {
  if (!value?.trim() || !Number.isFinite(Number(value)) || Number(value) < 0 || Number(value) > 2) {
    return "Enter a number between 0 and 2";
  }
}

// The model form no longer renders temperature. Keep a value the API already accepted, or the default.
export function preservedTemperature(existing: string | undefined): string {
  const value = existing?.trim();
  if (value && validateTemperature(value) === undefined) return value;
  return "1";
}
