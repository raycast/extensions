import type { Entry } from "../keepassxc/xml-entries-parser";
import { truncate } from "../utils/text";

/** The maximum length of the group label */
const GROUP_LABEL_LENGTH = 12;

/**
 * Gets an array of unique group names from the given entries
 *
 * Entries of the root group (empty path) are left out. The
 * groups are sorted case-insensitively
 *
 * @param entries - The KeePass database entries
 * @returns The unique group names
 */
const getGroups = (entries: Entry[]): string[] => {
  return [...new Set(entries.map(({ group }) => group).filter((group) => group !== ""))].sort((a, b) =>
    a.localeCompare(b),
  );
};

/**
 * Checks whether an entry has expired
 *
 * @param entry - The entry (those cached by the previous versions have no expiry time)
 * @returns Whether its expiry time has passed
 */
const isExpired = (entry: Entry): boolean => !!entry.expiryTime && new Date(entry.expiryTime) <= new Date();

/**
 * Gets the label of a group, for its tag
 *
 * A group too long to fit is shown by its name, after "…/" if it is
 * nested, as it's the one telling where the entry is
 *
 * @param group - The path of the group
 * @param max - The maximum length of the label
 * @returns The label, at most `max` characters long
 */
const getGroupLabel = (group: string, max = GROUP_LABEL_LENGTH): string =>
  truncate(group.length > max && group.includes("/") ? `…/${group.slice(group.lastIndexOf("/") + 1)}` : group, max);

export { getGroupLabel, getGroups, isExpired };
