import { Action, Detail, Icon, Keyboard, List } from "@raycast/api";
import { useEffect, useState } from "react";
import { GuideLink, MetaForgeUrl, getRarityColor } from "./api";
import { isUrl } from "./format";

// setTimeout fires immediately for delays past 2^31 - 1 ms (about 24.8 days).
const MAX_TIMEOUT = 2 ** 31 - 1;

/**
 * Current time, refreshed every minute so countdowns and statuses stay current while a view is open,
 * and also just after `wakeAt` when given, so a status that changes at an exact time flips right away.
 */
export function useNow(wakeAt?: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(interval);
  }, []);
  useEffect(() => {
    if (wakeAt === undefined) return;
    const delay = wakeAt - Date.now() + 250;
    if (delay > MAX_TIMEOUT) return;
    const timeout = setTimeout(() => setNow(Date.now()), Math.max(0, delay));
    return () => clearTimeout(timeout);
  }, [wakeAt]);
  return now;
}

export function loadFailure(what: string) {
  return {
    title: `Failed to load ${what}`,
    message: "MetaForge may be temporarily unavailable. Please try again.",
  };
}

export function rarityAccessory(rarity: string | null | undefined): List.Item.Accessory[] {
  return rarity ? [{ tag: { value: rarity, color: getRarityColor(rarity) } }] : [];
}

export function RarityMetadata({ rarity }: { rarity: string | null | undefined }) {
  if (!rarity) return null;
  return (
    <Detail.Metadata.TagList title="Rarity">
      <Detail.Metadata.TagList.Item text={rarity} color={getRarityColor(rarity)} />
    </Detail.Metadata.TagList>
  );
}

export function itemIcon(icon: string | null | undefined, fallback: Icon = Icon.Box) {
  return isUrl(icon) ? { source: icon, fallback } : fallback;
}

/** Guide actions from both the legacy `guide_links` array and the newer relative `guide_url`. */
export function GuideActions({ links, url }: { links?: GuideLink[] | null; url?: string | null }) {
  const guides = (links ?? []).map((link) => ({ title: link.label, url: MetaForgeUrl.absolute(link.url) }));
  if (url) {
    const absolute = MetaForgeUrl.absolute(url);
    if (!guides.some((guide) => guide.url === absolute)) guides.unshift({ title: "Open Guide", url: absolute });
  }
  return (
    <>
      {guides.map((guide, index) => (
        <Action.OpenInBrowser
          key={guide.url}
          title={guide.title}
          icon={Icon.Book}
          url={guide.url}
          shortcut={
            index === 0
              ? { macOS: { modifiers: ["cmd"], key: "g" }, Windows: { modifiers: ["ctrl"], key: "g" } }
              : undefined
          }
        />
      ))}
    </>
  );
}

export function RefreshAction({ onRefresh }: { onRefresh: () => void }) {
  return (
    <Action
      title="Refresh"
      icon={Icon.ArrowClockwise}
      onAction={onRefresh}
      shortcut={Keyboard.Shortcut.Common.Refresh}
    />
  );
}
