import { BundlePackage } from "./types";

export function packageFormat(url: string): BundlePackage["format"] | undefined {
  const path = new URL(url).pathname.toLowerCase();
  if (path.endsWith(".zip")) return "zip";
  if (path.endsWith(".dmg")) return "dmg";
  if (/\.(tar|tgz|tbz|txz|tar\.(gz|bz2|xz))$/.test(path)) return "tar";
  return undefined;
}
