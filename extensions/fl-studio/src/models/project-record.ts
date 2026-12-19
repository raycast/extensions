export type ProjectRecord = {
  id: string;
  locationId: string;
  relativePath: string;
  name: string;
  tags: string[];
  pinned: boolean;
  favorite: boolean;
  updatedAt: number;
};

export type ProjectRecordValues = Pick<ProjectRecord, "tags" | "pinned" | "favorite">;

export function normalizeTags(tags: readonly string[]): string[] {
  const normalized = tags.map((tag) => tag.trim().replace(/\s+/gu, " ").toLowerCase()).filter(Boolean);
  return [...new Set(normalized)].sort();
}

export function isEmptyRecord({ tags, pinned, favorite }: ProjectRecordValues): boolean {
  return tags.length === 0 && !pinned && !favorite;
}
