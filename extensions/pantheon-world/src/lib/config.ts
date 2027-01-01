export const LIMIT = 50;

const FTS_UNSAFE_CHARS = /[^\p{L}\p{N}\s]/gu;
export const buildFtsQuery = (raw: string) => {
  const terms = raw.replace(FTS_UNSAFE_CHARS, " ").split(/\s+/).filter(Boolean);

  if (terms.length === 0) return null;

  const last = terms.length - 1;
  return terms.map((t, i) => (i === last ? `${t}:*` : t)).join(" & ");
};
