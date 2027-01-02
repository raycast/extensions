import type { States } from "./plan.ts";
import type { Settings } from "./rayconfig.ts";

export type Change = { path: string; before: string; after: string; expected: boolean };

// Usage history changes whenever Raycast is used, so it is not a setting.
const IGNORED = new Set(["frecency", "calculatorHistory"]);
// Raycast records each run of this extension's own commands.
const OWN = /^(commands\[c:n:|nodeExtensions\[e:n:)[^\]]*\/hide-pro-(?:prototype|commands)(::[^\]]*)?\]/;
const PRIVATE = /(^|\.)(meta|localStorage|storedValues|anonymousId)(\.|\[|$)/;

function flatten(value: unknown, path: string, out: Map<string, unknown>) {
  if (Array.isArray(value)) {
    const keyed = value.length > 0 && value.every((item) => typeof item?.id === "string");
    if (value.length === 0) return;
    value.forEach((item, i) => flatten(item, keyed ? `${path}[${item.id}]` : `${path}[${i}]`, out));
  } else if (value && typeof value === "object") {
    for (const [key, item] of Object.entries(value)) flatten(item, path ? `${path}.${key}` : key, out);
  } else if (value !== undefined) out.set(path, value);
}

export function compareSettings(before: Settings, after: Settings, requested: States): Change[] {
  const maps = [before, after].map((settings) => {
    const out = new Map<string, unknown>();
    for (const [key, value] of Object.entries(settings)) if (!IGNORED.has(key)) flatten(value, key, out);
    return out;
  });
  const [a, b] = maps;
  const expected = new Set<string>();
  for (const [id, on] of Object.entries(requested)) {
    const [list, entries] = id.startsWith("e:r:")
      ? ["internalExtensions", before.internalExtensions]
      : ["commands", before.commands];
    // A switch that ended up the other way was not what the request asked for.
    if (b.get(`${list}[${id}].enabled`) !== on) continue;
    expected.add(`${list}[${id}].enabled`);
    // An item never customized has no entry, so its first change also adds these fields.
    if (!entries.some((entry) => entry.id === id)) {
      expected.add(`${list}[${id}].id`);
      expected.add(`${list}[${id}].extensionId`);
    }
  }
  return [...new Set([...a.keys(), ...b.keys()])]
    .filter((path) => a.get(path) !== b.get(path) && !OWN.test(path))
    .sort()
    .map((path) => {
      const show = (map: Map<string, unknown>) =>
        !map.has(path) ? "(not set)" : PRIVATE.test(path) ? "(hidden)" : JSON.stringify(map.get(path));
      return { path, before: show(a), after: show(b), expected: expected.has(path) };
    });
}
