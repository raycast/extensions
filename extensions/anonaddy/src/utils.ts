import type { Alias } from "./api";

export function isDeletedAlias(alias: Alias): boolean {
  return Boolean(alias.deleted_at);
}
