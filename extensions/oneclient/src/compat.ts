import { coerce, satisfies, SemVer, validRange } from "semver";
import { Contents, LOADERS, Needs } from "./jar";

export type Fit = "yes" | "no" | "unknown";

function fabricRange(range: string) {
  return range
    .replace(/-(?=\s|$)/g, "")
    .replace(/(^|[^\d.])(\d+\.\d+)-(?=\w)/g, "$1$2.0-")
    .replace(/^=?(\d+\.\d+)$/, "$1.0");
}

function inMaven(range: string, version: SemVer) {
  const parts = range.match(/[[(][^[(\])]*[\])]/g);
  if (!parts) return undefined;
  return parts.some((part) => {
    const [low, high = low] = part
      .slice(1, -1)
      .split(",")
      .map((v) => v.trim());
    const from = coerce(low);
    const to = coerce(high);
    if (from && (part[0] === "[" ? version.compare(from) < 0 : version.compare(from) <= 0)) return false;
    return !to || (part.endsWith("]") ? version.compare(to) <= 0 : version.compare(to) < 0);
  });
}

function versionFit({ minecraft, maven }: Needs, mcVersion: string): Fit {
  const version = coerce(mcVersion);
  if (!version || !minecraft.length || !/^[\d.]+$/.test(mcVersion)) return "unknown";
  const results = minecraft.map((range) => {
    if (maven) return inMaven(range, version);
    const known = fabricRange(range);
    return validRange(known) === null ? undefined : satisfies(version, known);
  });
  if (results.includes(true)) return "yes";
  return results.includes(undefined) ? "unknown" : "no";
}

export function fit(
  { kinds, needs }: Pick<Contents, "kinds" | "needs">,
  { mc_version, mc_loader }: { mc_version: string; mc_loader: number },
): Fit {
  if (kinds[0] !== "mod" && kinds[0] !== "modpack") return "unknown";
  if (mc_loader === 0 && kinds[0] === "mod") return "no";
  if (!needs.length) return "unknown";
  const results = needs.map((n) => (n.loaders.includes(mc_loader) ? versionFit(n, mc_version) : "no"));
  return (["yes", "unknown", "no"] as const).find((r) => results.includes(r))!;
}

export function madeFor({ needs }: Pick<Contents, "needs">) {
  return needs
    .map(({ loaders, minecraft }) => {
      const loader = loaders.length > 1 ? "Fabric" : LOADERS[loaders[0]];
      return [loader, minecraft.join(" or ").replace(/^\[([\d.]+)\]$/, "$1")].filter(Boolean).join(" ");
    })
    .join(", ");
}
