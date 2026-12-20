import { preferences, readNirvana } from "../lib/nirvana";
import type { Tag } from "../lib/model";

export default async function getAreas() {
  const data = await readNirvana<{ ok?: boolean; areas?: Tag[]; tags?: { type: string; name: string }[] }>(
    "get_areas_contexts_people",
    {},
  );
  const areas = data.areas || data.tags?.filter((t) => t.type === "area");
  if (data.ok === false || !areas) throw new Error("Could not read Areas.");
  return {
    areas: areas.map((a) => a.name),
    defaultCaptureArea: preferences().captureArea?.trim() || undefined,
    localTime: new Date().toLocaleString("sv-SE"),
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  };
}
