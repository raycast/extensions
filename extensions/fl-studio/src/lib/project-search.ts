export type ProjectSortField = "date" | "name";
export type ProjectSortDirection = "desc" | "asc";
export type ProjectSort = {
  field: ProjectSortField;
  direction: ProjectSortDirection;
};

export const DEFAULT_PROJECT_SORT: ProjectSort = { field: "date", direction: "desc" };

export type SearchableProject = {
  name: string;
  locationName: string;
  files: { name: string }[];
  extraTerms?: string[];
  tags?: string[];
  pinned?: boolean;
};

function isSubsequence(token: string, text: string): boolean {
  let offset = 0;
  for (const char of token) {
    const index = text.indexOf(char, offset);
    if (index === -1) return false;
    offset = index + char.length;
  }
  return true;
}

// A threshold of one only needs to examine the first mismatch and the remaining suffix.
function withinOneEdit(a: string, b: string): boolean {
  const [shorter, longer] = a.length <= b.length ? [a, b] : [b, a];
  if (longer.length - shorter.length > 1) return false;

  let mismatch = 0;
  while (mismatch < shorter.length && shorter[mismatch] === longer[mismatch]) mismatch++;
  if (shorter.length !== longer.length) {
    return shorter.slice(mismatch) === longer.slice(mismatch + 1);
  }

  return (
    shorter.slice(mismatch + 1) === longer.slice(mismatch + 1) ||
    (shorter[mismatch] === longer[mismatch + 1] &&
      shorter[mismatch + 1] === longer[mismatch] &&
      shorter.slice(mismatch + 2) === longer.slice(mismatch + 2))
  );
}

function hasTypoMatch(token: string, word: string): boolean {
  for (const size of [token.length - 1, token.length, token.length + 1]) {
    for (let start = 0; start + size <= word.length; start++) {
      if (withinOneEdit(token, word.slice(start, start + size))) return true;
    }
  }
  return false;
}

function score(token: string, text: string): number {
  if (!token) return 0;
  if (token === text) return 1000;
  const words = text.split(/[\s_.-]+/u);
  if (words.some((word) => word.startsWith(token))) return 800;
  if (text.includes(token)) return 600;
  if (isSubsequence(token, text)) return 300;
  if (token.length >= 4 && words.some((word) => hasTypoMatch(token, word))) return 150;
  return 0;
}

function normalizeSearchText(text: string): string {
  return text.normalize("NFC").toLowerCase();
}

export function scoreTokenAgainstText(token: string, text: string): number {
  return score(normalizeSearchText(token), normalizeSearchText(text));
}

function scoreTag(token: string, tags: string[]): number {
  if (tags.includes(token)) return 1000;
  return tags.some((tag) => tag.startsWith(token)) ? 800 : 0;
}

export function compareBySort<T extends { name: string; modifiedAt: number; pinned?: boolean }>(
  a: T,
  b: T,
  sort: ProjectSort,
): number {
  const byPinned = Number(b.pinned === true) - Number(a.pinned === true);
  if (byPinned) return byPinned;
  const byNameAsc = a.name.localeCompare(b.name, "en", { sensitivity: "base" }) || a.name.localeCompare(b.name, "en");
  const byDateDesc = b.modifiedAt - a.modifiedAt;
  if (sort.field === "name") {
    const byName = sort.direction === "desc" ? -byNameAsc : byNameAsc;
    return byName || byDateDesc;
  }
  const byDate = sort.direction === "asc" ? -byDateDesc : byDateDesc;
  return byDate || byNameAsc;
}

export function filterAndSortProjects<T extends SearchableProject & { modifiedAt: number }>(
  projects: T[],
  query: string,
  sort: ProjectSort = DEFAULT_PROJECT_SORT,
): T[] {
  const tokens = normalizeSearchText(query)
    .trim()
    .split(/\s+/u)
    .filter((token) => token && token !== "#");
  const compare = (a: T, b: T) => compareBySort(a, b, sort);
  if (tokens.length === 0) return projects.toSorted(compare);

  const matches = [];
  for (const project of projects) {
    const fields = [
      project.name,
      ...project.files.map(({ name }) => name),
      project.locationName,
      ...(project.extraTerms ?? []),
    ].map(normalizeSearchText);
    const tags = (project.tags ?? []).map(normalizeSearchText);
    const scores = tokens.map((token) =>
      token.startsWith("#")
        ? scoreTag(token.slice(1), tags)
        : fields.reduce((best, field) => Math.max(best, score(token, field)), 0),
    );
    if (scores.every((value) => value > 0)) {
      matches.push({ project, score: scores.reduce((total, value) => total + value, 0) });
    }
  }
  return matches.sort((a, b) => b.score - a.score || compare(a.project, b.project)).map(({ project }) => project);
}
