import type { LastVisit } from "./launch.ts";
import { listStreamMetadata } from "./workstream.ts";
import type { Settings } from "./workstream.ts";

export function readWidgetStreams(settings: Settings) {
  return listStreamMetadata(settings, 5_000);
}

export async function readResumeCard(
  settings: Settings,
  visit: LastVisit | undefined,
) {
  const streams = await readWidgetStreams(settings);
  if (!streams) return { status: "unsupported" } as const;
  if (!streams.length) return { status: "empty" } as const;
  if (!visit) return { status: "no-history" } as const;
  if (
    !streams.some(
      ({ name, path }) => name === visit.name && path === visit.path,
    )
  ) {
    return { status: "removed" } as const;
  }
  return { status: "ready", visit } as const;
}
