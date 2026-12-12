export function displayNumber(raw: string): number {
  const normalized = raw.trim();
  const number = Number(normalized);
  if (
    !/^[1-9]\d*$/.test(normalized) ||
    !Number.isSafeInteger(number) ||
    number > 2147483647
  ) {
    throw new Error(
      "Enter a positive display number. Run List Displays to see available numbers.",
    );
  }
  return number;
}
