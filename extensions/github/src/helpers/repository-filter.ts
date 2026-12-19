/**
 * Build a GitHub search filter scoped to the given owners.
 * GitHub ORs repeated `user:`/`org:` qualifiers, so the result matches repositories owned by any of them.
 */
export function buildOwnerSearchFilter(owners: {
  userLogin?: string | null;
  orgLogins?: (string | null | undefined)[];
}) {
  const qualifiers = [
    ...(owners.userLogin ? [`user:${owners.userLogin}`] : []),
    ...(owners.orgLogins ?? []).filter((login): login is string => !!login).map((login) => `org:${login}`),
  ];

  return qualifiers.join(" ");
}

/**
 * Check whether a repository's `owner/name` belongs to one of the owners in a `user:`/`org:` search filter.
 * Returns `true` when the filter contains no owner qualifiers.
 */
export function matchesOwnerSearchFilter(nameWithOwner: string, searchFilter: string | null | undefined) {
  const owners = (searchFilter ?? "")
    .split(/\s+/)
    .map((qualifier) => /^(?:user|org):(.+)$/i.exec(qualifier)?.[1]?.toLowerCase())
    .filter((login): login is string => !!login);

  if (owners.length === 0) {
    return true;
  }

  const owner = nameWithOwner.split("/")[0]?.toLowerCase();
  return owners.includes(owner);
}

/**
 * GitHub search qualifiers for the extension's Repository Filter Mode and Repository List.
 * A selected repository replaces the list. `all`, or an empty list, adds no qualifier.
 */
export function buildRepositorySearchFilter(
  filterMode: string,
  repositoryList: readonly string[],
  selectedRepository: string | null,
): string {
  if (selectedRepository) {
    return `repo:${selectedRepository}`;
  }

  const list = repositoryList.filter(Boolean);
  return filterMode === "all"
    ? ""
    : filterMode === "exclude"
      ? list.map((repo) => `-repo:${repo}`).join(" ")
      : list.map((repo) => `repo:${repo}`).join(" ");
}

const WIDGET_PULL_REQUEST_QUALIFIERS = {
  assigned: "assignee",
  authored: "author",
  review: "review-requested",
} as const;

export type MyPullRequestsWidgetView = keyof typeof WIDGET_PULL_REQUEST_QUALIFIERS;

/** Split the Repository List preference the same way the command and menu bar do. */
export function parseRepositoryList(repositoryList: string | null | undefined): string[] {
  return (repositoryList ?? "")
    .split(",")
    .map((repository) => repository.trim())
    .filter((repository) => repository.length > 0);
}

/**
 * Search query for the My Pull Requests widget.
 * Same open-pull-request qualifiers as before, plus the shared repository filter.
 */
export function buildMyPullRequestsWidgetQuery(options: {
  view: MyPullRequestsWidgetView;
  login: string;
  includeDrafts: boolean;
  filterMode: string;
  repositoryList: string | null | undefined;
}): string {
  const qualifier = WIDGET_PULL_REQUEST_QUALIFIERS[options.view];
  const repositoryFilter = buildRepositorySearchFilter(
    options.filterMode,
    parseRepositoryList(options.repositoryList),
    null,
  );

  return [
    "is:pr",
    "is:open",
    `${qualifier}:${options.login}`,
    options.includeDrafts ? "" : "draft:false",
    repositoryFilter,
  ]
    .filter(Boolean)
    .join(" ");
}
