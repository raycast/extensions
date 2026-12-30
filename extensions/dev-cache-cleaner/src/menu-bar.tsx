import { Icon, launchCommand, LaunchType, MenuBarExtra, showHUD } from "@raycast/api";
import { useEffect, useState } from "react";
import { CATEGORY_META } from "./types";
import type { CachedScan, ScanCategory, ScanResult } from "./types";
import { scanAll } from "./scanners";
import { formatBytes } from "./utils/disk";
import { getCachedScan, refreshStaleScan } from "./utils/cache-store";
import { isSafeToClean } from "./utils/cleaner";
import { scanAgeLabel } from "./utils/scan-age";

/** A run that found another launch scanning reads the stored scan again this much later, if still loaded. */
const REREAD_AFTER_SKIP_MS = 20 * 1000;

/**
 * The stored scan, scanned again once it is a day old: the manifest's hourly interval lets the
 * background run notice within the hour, and only then does it scan. A run that finds another
 * launch scanning shows the stored scan, and the newer one if the menu is still open by the time
 * that scan should be stored.
 */
export default function CacheStatusMenuBar() {
  const [scan, setScan] = useState<CachedScan | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  // this launch is scanning a stale scan again
  const [isScanning, setIsScanning] = useState(false);

  useEffect(() => {
    let reread: ReturnType<typeof setTimeout> | undefined;
    refreshStaleScan(scanAll, setScan, setIsScanning)
      .then((outcome) => {
        if (outcome !== "skipped") return;
        reread = setTimeout(() => getCachedScan().then(setScan, () => undefined), REREAD_AFTER_SKIP_MS);
      })
      // keeps Raycast from unloading the command until the scan has been stored
      .finally(() => setIsLoading(false));
    return () => clearTimeout(reread);
  }, []);

  const results = scan?.results ?? [];
  const totalSize = results.reduce((sum, r) => sum + r.size, 0);
  // what Clean Safe Caches removes, as the widget counts it
  const safeSize = results.filter(isSafeToClean).reduce((sum, r) => sum + r.size, 0);
  const lastScan = `Last scan: ${scanAgeLabel(scan?.scannedAt, Date.now())}`;

  const grouped = new Map<ScanCategory, ScanResult[]>();
  for (const r of results) {
    if (r.size < 10 * 1024 * 1024) continue;
    const list = grouped.get(r.category) ?? [];
    list.push(r);
    grouped.set(r.category, list);
  }

  const isBusy = isLoading || isScanning;
  // a stale scan keeps its total in the menu bar while it is scanned again
  const title = isBusy && results.length === 0 ? "..." : formatBytes(totalSize);

  return (
    <MenuBarExtra icon={Icon.HardDrive} title={title} isLoading={isLoading}>
      <MenuBarExtra.Section>
        <MenuBarExtra.Item
          title="Scan & Clean..."
          icon={Icon.MagnifyingGlass}
          onAction={() => {
            launchCommand({ name: "scan-caches", type: LaunchType.UserInitiated }).catch(() =>
              showHUD("Could not open Scan & Clean"),
            );
          }}
        />
        <MenuBarExtra.Item
          title="Clean Safe Caches"
          icon={Icon.Trash}
          onAction={() => {
            launchCommand({ name: "clean-safe-caches", type: LaunchType.UserInitiated }).catch(() =>
              showHUD("Could not open Clean Safe Caches"),
            );
          }}
        />
      </MenuBarExtra.Section>
      {results.length > 0 ? (
        <>
          <MenuBarExtra.Section title={`Total: ${formatBytes(totalSize)} (${formatBytes(safeSize)} safe)`}>
            <MenuBarExtra.Item title={isScanning ? `${lastScan}, scanning again...` : lastScan} icon={Icon.Clock} />
          </MenuBarExtra.Section>
          {Array.from(grouped.entries()).map(([category, items]) => {
            const catSize = items.reduce((sum, r) => sum + r.size, 0);
            return (
              <MenuBarExtra.Section key={category} title={`${CATEGORY_META[category].title} — ${formatBytes(catSize)}`}>
                {items.slice(0, 5).map((r) => (
                  <MenuBarExtra.Item key={r.id} title={r.title} subtitle={formatBytes(r.size)} icon={Icon.Circle} />
                ))}
                {items.length > 5 && (
                  <MenuBarExtra.Item title={`... and ${items.length - 5} more`} icon={Icon.Ellipsis} />
                )}
              </MenuBarExtra.Section>
            );
          })}
        </>
      ) : (
        <MenuBarExtra.Section>
          <MenuBarExtra.Item
            title={isBusy ? "Scanning caches..." : scan ? "No caches found" : "No scan yet"}
            icon={isBusy ? Icon.Clock : Icon.CheckCircle}
          />
        </MenuBarExtra.Section>
      )}
    </MenuBarExtra>
  );
}
