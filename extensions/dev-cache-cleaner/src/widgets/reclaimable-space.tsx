import { Action, ActionPanel, Color, Icon, LaunchType, Widget, launchCommand } from "@raycast/api";
import { useEffect, useState } from "react";
import { getCachedScan } from "../utils/cache-store";
import { getDiskSpace } from "../utils/disk";
import { Card, DiskTone, UNREADABLE, sameCard, widgetCard } from "../utils/widget-model";

/** A visible card reads the cached scan and the disk again this often, so a scan or a clean shows up. */
const REREAD_MS = 60 * 1000;

const TONE_COLOR: Record<DiskTone, Color> = { normal: Color.Blue, high: Color.Orange, critical: Color.Red };

/** The card from the cached scan and the disk; it never rejects, so `isLoading` always ends. */
async function readCard(): Promise<Card> {
  try {
    const [scan, disk] = await Promise.all([
      getCachedScan(),
      // without the disk the card still shows the scan's two numbers
      getDiskSpace().catch((error) => {
        console.error("[Widget] Cannot read the disk space:", error);
        return undefined;
      }),
    ]);
    return widgetCard(scan, disk, Date.now());
  } catch (error) {
    console.error("[Widget] Cannot read the cached scan:", error);
    return { items: [], empty: UNREADABLE };
  }
}

function openCommand(name: "scan-caches" | "clean-safe-caches") {
  return launchCommand({ name, type: LaunchType.UserInitiated });
}

/**
 * The space the last scan found, the part Clean Safe Caches removes, and the free disk space. The
 * widget never scans: a full scan walks the project folders and can outlast a widget run, so it
 * reads what the menu bar, Scan Caches and Clean Safe Caches leave in LocalStorage. Clean Safe Caches scans
 * again and lists what it will remove before it asks to clean, so the action needs no alert here.
 */
export default function ReclaimableSpace() {
  const [card, setCard] = useState<Card>();

  useEffect(() => {
    let live = true;
    const read = () =>
      readCard().then((next) => {
        // keep the render when nothing changed: a new one would expire the action the user is about to pick
        if (live) setCard((current) => (current && sameCard(current, next) ? current : next));
      });
    read();
    // a card left open stays mounted: the manifest's interval refreshes only a hidden one
    const timer = setInterval(read, REREAD_MS);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, []);

  return (
    <Widget.Stats
      isLoading={card === undefined}
      actions={
        <ActionPanel>
          <Action title="Scan Caches" icon={Icon.MagnifyingGlass} onAction={() => openCommand("scan-caches")} />
          <Action title="Clean Safe Caches" icon={Icon.Trash} onAction={() => openCommand("clean-safe-caches")} />
        </ActionPanel>
      }
    >
      {card && <Widget.EmptyState title={card.empty.title} subtitle={card.empty.subtitle} />}
      {card?.items.map(({ id, tone, ...item }) => (
        <Widget.Stats.Item key={id} id={id} {...item} color={tone && TONE_COLOR[tone]} />
      ))}
    </Widget.Stats>
  );
}
