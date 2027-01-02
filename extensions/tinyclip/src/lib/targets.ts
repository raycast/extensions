/** Somewhere TinyClip knows the size limit of. The id is what goes in a `tinyclip://` link. */
export interface Service {
  id: string;
  name: string;
}

/** The services with their own command. They are also what the list shows until the helper has reported the rest. */
export const commonServices = {
  email: { id: "email", name: "Email" },
  discord: { id: "discord", name: "Discord" },
  whatsapp: { id: "whatsapp", name: "WhatsApp" },
} as const satisfies Record<string, Service>;

/** Where a video is going: a service, or a size limit in megabytes. */
export type Target = Service | number;

// The range the TinyClip helper accepts.
const smallestSize = 0.1;
const largestSize = 1_000_000;

/** Reads "30", "7.5", "7,5" or "30 MB". */
export function parseSize(text: string): number | undefined {
  const match = /^(\d+(?:[.,]\d+)?)\s*(?:mb?)?$/i.exec(text.trim());
  if (!match) return undefined;
  const size = Number(match[1].replace(",", "."));
  return size >= smallestSize && size <= largestSize ? size : undefined;
}

/** Identifies a target in the list, and in storage as the one used last. */
export function targetKey(target: Target): string {
  return typeof target === "number" ? String(target) : target.id;
}

export function targetTitle(target: Target): string {
  return typeof target === "number" ? `Under ${target} MB` : target.name;
}

/** The targets to list for what has been typed. The one used last comes first, then `size`, then the services. */
export function listTargets(
  services: readonly Service[],
  searchText = "",
  { size, lastUsed }: { size?: number; lastUsed?: string } = {},
): Target[] {
  const typed = parseSize(searchText);
  if (typed !== undefined) return [typed];

  const targets: Target[] = size === undefined ? [...services] : [size, ...services];
  const query = searchText.trim().toLowerCase();
  return targets
    .sort((a, b) => Number(targetKey(b) === lastUsed) - Number(targetKey(a) === lastUsed))
    .filter((target) => targetTitle(target).toLowerCase().includes(query));
}
