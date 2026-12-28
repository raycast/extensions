/**
 * What `link` fails with on a volume that has no hard links (FAT, exFAT, some network shares). On Windows such a volume
 * answers with "incorrect function", which Node passes on as `EISDIR`.
 */
const NO_HARD_LINKS = new Set(["EPERM", "ENOTSUP", "ENOSYS", "EOPNOTSUPP", "EXDEV", "EINVAL", "EISDIR"]);

/** Whether a failed `link` only says that the volume has no hard links: a rename to a free name does instead. */
export function lacksHardLinks(error: unknown): boolean {
  return NO_HARD_LINKS.has((error as NodeJS.ErrnoException | undefined)?.code ?? "");
}
