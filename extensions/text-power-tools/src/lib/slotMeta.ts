export const SLOT_METADATA_KEY = "slotMeta.v1";

export interface SlotMetadata {
  name?: string;
  updatedAt?: number;
}

export type SlotMetadataMap = Record<string, SlotMetadata>;

export interface SearchableSlot {
  id: number;
  content: string;
  name?: string;
  updatedAt?: number;
}

const VALID_SLOT_KEY_REGEX = /^\d+$/;

export function parseSlotMetadataMap(raw: string | undefined): SlotMetadataMap {
  if (!raw) {
    return {};
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {};
    }

    const result: SlotMetadataMap = {};
    for (const [key, entry] of Object.entries(parsed)) {
      if (!VALID_SLOT_KEY_REGEX.test(key) || !entry || typeof entry !== "object" || Array.isArray(entry)) {
        continue;
      }
      const record = entry as Record<string, unknown>;
      const meta: SlotMetadata = {};
      if (typeof record.name === "string") {
        const trimmed = record.name.trim();
        if (trimmed) {
          meta.name = trimmed;
        }
      }
      if (typeof record.updatedAt === "number" && Number.isFinite(record.updatedAt)) {
        meta.updatedAt = record.updatedAt;
      }
      if (meta.name !== undefined || meta.updatedAt !== undefined) {
        result[key] = meta;
      }
    }
    return result;
  } catch {
    return {};
  }
}

export function updateSlotMetadata(existing: SlotMetadataMap, slotId: number, patch: SlotMetadata): SlotMetadataMap {
  if (!Number.isInteger(slotId) || slotId < 1) {
    throw new Error("Slot ID must be a positive integer.");
  }

  const key = String(slotId);
  const current = existing[key] ?? {};
  const updated: SlotMetadata = { ...current };

  if (Object.prototype.hasOwnProperty.call(patch, "name")) {
    const trimmed = typeof patch.name === "string" ? patch.name.trim() : "";
    if (trimmed) {
      updated.name = trimmed;
    } else {
      delete updated.name;
    }
  }

  if (Object.prototype.hasOwnProperty.call(patch, "updatedAt")) {
    if (typeof patch.updatedAt === "number" && Number.isFinite(patch.updatedAt)) {
      updated.updatedAt = patch.updatedAt;
    } else {
      delete updated.updatedAt;
    }
  }

  const next: SlotMetadataMap = { ...existing };
  if (updated.name === undefined && updated.updatedAt === undefined) {
    delete next[key];
  } else {
    next[key] = updated;
  }
  return next;
}

export function searchSlotsByNameOrContent<T extends SearchableSlot>(slots: readonly T[], query: string): T[] {
  const normalized = query.trim().toLocaleLowerCase();
  if (!normalized) {
    return [...slots];
  }

  return slots.filter((slot) => {
    const nameMatch = slot.name ? slot.name.toLocaleLowerCase().includes(normalized) : false;
    const contentMatch = slot.content.toLocaleLowerCase().includes(normalized);
    return nameMatch || contentMatch;
  });
}
