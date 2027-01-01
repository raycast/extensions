const CARD_ID = /^[0-9a-z]{31,37}$/;

export const parseCardReference = (input: string): string | null => {
  const value = input.trim();
  if (CARD_ID.test(value)) {
    return value;
  }
  if (!URL.canParse(value)) {
    return null;
  }
  const fromLink = new URL(value).searchParams.get("card")?.trim() ?? "";
  return CARD_ID.test(fromLink) ? fromLink : null;
};
