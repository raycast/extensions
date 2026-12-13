import { Cache, Icon, type Image } from "@raycast/api";
import { uniq } from "es-toolkit";
import { useEffect, useMemo, useState } from "react";

import { dashboardIconSource, fetchIconifySVGs, resolveIconifyName } from "../lib/dashboard-icons";

export function dashboardListIcon(
  value: string | undefined,
  inlineIcons: Readonly<Record<string, string>>,
): Image.ImageLike {
  const source = dashboardIconSource(value, inlineIcons);
  return source ? { source, fallback: Icon.AppWindow } : Icon.AppWindow;
}

export function useInlineIcons(icons: readonly (string | undefined)[]): Record<string, string> {
  const cache = useMemo(() => new Cache({ namespace: "iconify-v1" }), []);
  const [fetched, setFetched] = useState<Record<string, string>>({});

  const iconifyNames = useMemo(
    () => uniq(icons.map((icon) => resolveIconifyName(icon)).filter((name): name is string => Boolean(name))).sort(),
    [icons],
  );

  const iconifyKey = iconifyNames.join(",");

  const inlineIcons = useMemo(() => {
    const resolved: Record<string, string> = {};
    for (const name of iconifyNames) {
      const svg = fetched[name] ?? cache.get(name);
      if (svg) resolved[name] = svg;
    }
    return resolved;
  }, [cache, fetched, iconifyNames]);

  useEffect(() => {
    const names = iconifyKey ? iconifyKey.split(",") : [];
    const missing = names.filter((name) => !cache.has(name));
    if (missing.length === 0) return;

    const controller = new AbortController();
    void fetchIconifySVGs(missing, controller.signal).then((loaded) => {
      if (controller.signal.aborted) return;
      const entries = Object.entries(loaded);
      if (entries.length === 0) return;
      for (const [name, svg] of entries) {
        cache.set(name, svg);
      }
      setFetched((previous) => ({ ...previous, ...loaded }));
    });

    return () => controller.abort();
  }, [cache, iconifyKey]);

  return inlineIcons;
}
