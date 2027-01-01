export type QualifierKey = "language" | "user" | "org" | "stars" | "fork" | "sort";

/**
 * One piece of search bar text: a quoted phrase, a word, or a qualifier such as `language:rust`,
 * `language:"jupyter notebook"` or `-language:rust`. A qualifier inside a quoted phrase is part of
 * the phrase, not a qualifier.
 */
interface Token {
  text: string;
  key?: string;
  value?: string;
  negated: boolean;
}

// A quoted phrase (closed or not), or a run of non-space text that may contain a quoted value.
const TOKEN_PATTERN = /"[^"]*"?|[^\s"]+(?:"[^"]*"?[^\s"]*)*/g;
// `(?!\/\/)` keeps a pasted URL (https://…) from reading as a qualifier.
const QUALIFIER_PATTERN = /^(-?)([a-z][a-z-]*):(?!\/\/)(.+)$/i;

function tokenize(text: string): Token[] {
  return [...text.matchAll(TOKEN_PATTERN)].map(([raw]) => {
    const qualifier = raw.startsWith('"') ? null : raw.match(QUALIFIER_PATTERN);
    return qualifier
      ? { text: raw, negated: qualifier[1] === "-", key: qualifier[2].toLowerCase(), value: qualifier[3] }
      : { text: raw, negated: false };
  });
}

function join(tokens: Token[]) {
  return tokens.map((token) => token.text).join(" ");
}

function unquote(value: string) {
  return value.replace(/^"(.*)"$/, "$1");
}

function quoteIfNeeded(value: string) {
  return /\s/.test(value) ? `"${value}"` : value;
}

/** Filters only ever set positive qualifiers; `-key:` exclusions are the user's own and left alone. */
function isFilter(token: Token, key: string) {
  return token.key === key && !token.negated;
}

export function getQualifier(text: string, key: QualifierKey): string | undefined {
  const token = tokenize(text).findLast((candidate) => isFilter(candidate, key));
  return token?.value === undefined ? undefined : unquote(token.value);
}

export function hasQualifier(text: string, key: QualifierKey) {
  return getQualifier(text, key) !== undefined;
}

/** Replaces every `key:` qualifier in `text` with `key:value`, or removes them when `value` is undefined. */
/**
 * `tokens` plus `addition` at the end, with a trailing space so typing continues after it. An
 * unfinished quoted phrase (the user is still typing it) stays last, or it would swallow `addition`.
 */
function appendTo(tokens: Token[], addition: string): string {
  const last = tokens.at(-1);
  if (last && (last.text.match(/"/g) ?? []).length % 2 === 1) {
    return [join(tokens.slice(0, -1)), addition, last.text].filter(Boolean).join(" ");
  }
  return `${[join(tokens), addition].filter(Boolean).join(" ")} `;
}

export function setQualifier(text: string, key: QualifierKey, value: string | undefined): string {
  const rest = tokenize(text).filter((token) => !isFilter(token, key));
  return value === undefined ? join(rest) : appendTo(rest, `${key}:${quoteIfNeeded(value)}`);
}

/** Owner qualifiers are exclusive: picking a user clears any org, and the reverse. */
export function setOwner(text: string, owner: { key: "user" | "org"; login: string } | undefined) {
  const cleared = setQualifier(setQualifier(text, "user", undefined), "org", undefined);
  return owner ? setQualifier(cleared, owner.key, owner.login) : cleared;
}

export function stripQualifiers(text: string) {
  return join(tokenize(text).filter((token) => !token.key));
}

export function hasAnyQualifier(text: string) {
  return tokenize(text).some((token) => token.key);
}

// `user:` and `org:` both pick the owner, so typing either overrides a preference that sets the other.
function family(key: string) {
  return key === "org" ? "user" : key;
}

/**
 * Filter families the user has chosen a value for. An exclusion (`-user:someone`) only narrows the
 * search, so it does not replace a preference or remembered filter of the same family.
 */
function chosenFamilies(tokens: Token[]) {
  return new Set(tokens.flatMap((token) => (token.key && !token.negated ? [family(token.key)] : [])));
}

export interface SearchPreferences {
  users?: string;
  additionalFilters?: string;
}

/**
 * The query sent to GitHub: the search bar text plus the qualifiers from preferences and the sort
 * picked in the dropdown. A qualifier typed in the search bar wins over a preference or the
 * dropdown that sets the same thing.
 */
export function buildSearchQuery(searchText: string, prefs: SearchPreferences, sort?: string): string {
  const typed = tokenize(searchText);
  const typedFamilies = chosenFamilies(typed);
  const parts: string[] = [];

  const users = (prefs.users ?? "")
    .split(",")
    .map((user) => user.trim())
    .filter(Boolean);
  if (users.length > 0 && !typedFamilies.has("user")) {
    parts.push(users.map((user) => `user:${user}`).join(" "));
  }

  const additional = tokenize(prefs.additionalFilters ?? "").filter(
    (token) => !token.key || !typedFamilies.has(family(token.key)),
  );
  parts.push(join(additional));

  if (sort && !typedFamilies.has("sort")) {
    parts.push(`sort:${sort}`);
  }

  parts.push(join(typed));

  return parts.filter(Boolean).join(" ");
}

/** The qualifiers the Filters actions manage; these are remembered between launches. */
const FILTER_KEYS = new Set<string>(["language", "user", "org", "stars", "fork"]);

/** The Filters qualifiers in `text`, as search bar text, e.g. `language:Rust stars:>100`. */
export function extractFilters(text: string): string {
  return join(tokenize(text).filter((token) => token.key && !token.negated && FILTER_KEYS.has(token.key)));
}

function matchesStars(count: number, range: string) {
  const between = range.match(/^(\d+)\.\.(\d+)$/);
  if (between) {
    return count >= Number(between[1]) && count <= Number(between[2]);
  }
  const compare = range.match(/^(>=|<=|>|<)?(\d+)$/);
  if (!compare) {
    return false;
  }
  const limit = Number(compare[2]);
  switch (compare[1]) {
    case ">":
      return count > limit;
    case ">=":
      return count >= limit;
    case "<":
      return count < limit;
    case "<=":
      return count <= limit;
    default:
      return count === limit;
  }
}

// Qualifiers a visited repository can be checked against locally (sort excludes nothing). Anything
// else (topic:, in:, exclusions) can't be checked, so visited repositories are hidden rather than
// shown against a filter they may break.
const LOCAL_KEYS = new Set(["language", "user", "org", "stars", "sort", "fork"]);

/**
 * Whether a visited repository fits the qualifiers in `query`. Pass the effective query from
 * `buildSearchQuery`, so visited rows obey exactly what GitHub is asked, preferences included.
 */
export function matchesFilters(
  repository: { nameWithOwner: string; stargazerCount: number; isFork?: boolean; primaryLanguage?: { name: string } },
  query: string,
  viewerLogin?: string,
): boolean {
  const qualifiers = tokenize(query).filter((token) => token.key);
  const checkable = qualifiers.every((token) => !token.negated && LOCAL_KEYS.has(token.key!));
  if (!checkable) {
    return false;
  }

  // GitHub reads repeated `language:` or owner qualifiers as alternatives, so any one may match.
  const values = (...keys: string[]) =>
    qualifiers.filter((token) => keys.includes(token.key!)).map((token) => unquote(token.value!).toLowerCase());

  const languages = values("language");
  const language = repository.primaryLanguage?.name.toLowerCase();
  if (languages.length > 0 && (!language || !languages.includes(language))) {
    return false;
  }

  const owners = values("user", "org").map((login) => (login === "@me" ? viewerLogin?.toLowerCase() : login));
  const owner = repository.nameWithOwner.split("/")[0].toLowerCase();
  if (owners.length > 0 && !owners.includes(owner)) {
    return false;
  }

  // History saved before `isFork` was fetched has no fork status. Most repositories are not forks,
  // so unknown counts as a non-fork: `fork:false` keeps it, `fork:only` hides it.
  const fork = values("fork").at(-1);
  if ((fork === "false" && repository.isFork === true) || (fork === "only" && repository.isFork !== true)) {
    return false;
  }

  return values("stars").every((range) => matchesStars(repository.stargazerCount, range));
}

/** `text` plus the remembered `filters`, skipping any filter `text` already sets for itself. */
export function withFilters(text: string, filters: string): string {
  const typedFamilies = chosenFamilies(tokenize(text));
  const kept = join(tokenize(filters).filter((token) => token.key && !typedFamilies.has(family(token.key))));
  return kept ? appendTo(tokenize(text), kept) : text;
}

/** Whether `query` asks for the signed-in user's own repositories, which needs their login to check locally. */
export function needsViewerLogin(query: string): boolean {
  return tokenize(query).some(
    (token) => (token.key === "user" || token.key === "org") && !token.negated && unquote(token.value!) === "@me",
  );
}
