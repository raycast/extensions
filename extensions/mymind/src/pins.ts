import { z } from "zod";
import type { MyMindObject } from "./types";

const PinSchema = z.object({
  objectId: z.string().min(1),
  position: z.number().int().nonnegative(),
});

export type Pin = z.infer<typeof PinSchema>;

export function parsePins(data: unknown): Pin[] {
  return PinSchema.array()
    .parse(data)
    .sort((a, b) => a.position - b.position);
}

export async function resolvePins(
  pins: Pin[],
  fetchObjects: (query: { ids: string[]; limit: number }) => Promise<MyMindObject[]>,
): Promise<MyMindObject[]> {
  const ids = [...new Set(pins.map((pin) => pin.objectId))];
  if (!ids.length) return [];

  const objects = await fetchObjects({ ids, limit: ids.length });
  const byId = new Map(objects.map((object) => [object.id, object]));
  return ids.flatMap((id) => {
    const object = byId.get(id);
    return object && !object.deleted ? [object] : [];
  });
}
