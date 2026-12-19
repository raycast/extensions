import { randomUUID } from "node:crypto";

export function newSectionId(): string {
  return `section-${randomUUID()}`;
}

export function newItemId(): string {
  return `item-${randomUUID()}`;
}

export function newId(prefix: "section" | "item"): string {
  return `${prefix}-${randomUUID()}`;
}
