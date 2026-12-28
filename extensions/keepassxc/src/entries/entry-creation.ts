import type { Group } from "../keepassxc/xml-entries-parser";

/**
 * Gets the path of an entry, as the KeePassXC CLI finds it
 *
 * The path is absolute: the CLI searches a relative one in every group
 *
 * @param group - The group of the entry (empty for the root group)
 * @param title - The title of the entry
 * @returns The path (e.g. `/Work/GitHub`)
 */
const getEntryPath = (group: string, title: string): string => {
  return `/${group ? `${group}/` : ""}${title}`;
};

/**
 * Gets the groups to create, parents first, for a group to exist
 *
 * @param groupPaths - The paths of the existing groups
 * @param group - The group that must exist (empty for the root group)
 * @returns The paths of the missing groups, from the highest to the given one
 */
const getMissingGroups = (groupPaths: string[], group: string): string[] => {
  const levels = group.split("/").filter(Boolean);
  return levels.map((_, i) => levels.slice(0, i + 1).join("/")).filter((path) => !groupPaths.includes(path));
};

/**
 * Checks the title of an entry to create
 *
 * The KeePassXC CLI finds entries by their path, so a title can't contain `/`, and
 * must be unique in its group. It can be empty (`/group/`), for one entry per group
 *
 * @param title - The title
 * @param group - The group the entry is created in
 * @param groups - The groups of the database
 * @returns The error, or `undefined` if the title is valid
 */
const validateTitle = (title: string, group: string, groups: Group[]): string | undefined => {
  if (title.includes("/")) return "This extension can't create titles with /. Use the KeePassXC app instead";
  if (groups.find(({ path }) => path === group)?.titles.includes(title))
    return "Title already used in this group. Choose another or use the KeePassXC app";
};

export { getEntryPath, getMissingGroups, validateTitle };
