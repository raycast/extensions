import type { Color } from "@raycast/api";
import type { AMSReport, AMSUnit } from "./types";

function mergeById<T extends { id?: string | number }>(
  current: T[],
  changes: T[],
  merge: (previous: T | undefined, change: T) => T,
): T[] {
  const items = new Map(current.map((item, index) => [String(item.id ?? index), item]));
  for (const [index, change] of changes.entries()) {
    const id = String(change.id ?? index);
    items.set(id, merge(items.get(id), change));
  }
  return [...items.values()];
}

export function createAMSStore() {
  let units: AMSUnit[] | undefined;
  const listeners = new Set<() => void>();

  return {
    getSnapshot: () => units,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    update(report: AMSReport | null, isDelta: boolean) {
      const reportedUnits = report === null ? [] : report.ams;
      // A tray change can report only the active tray and omit the list of units entirely.
      if (!Array.isArray(reportedUnits)) return;

      units =
        isDelta && units && reportedUnits.length
          ? mergeById(units, reportedUnits, (previous, unit) => ({
              ...previous,
              ...unit,
              tray:
                previous?.tray && unit.tray?.length
                  ? mergeById(previous.tray, unit.tray, (previousTray, tray) =>
                      Object.keys(tray).length === 1 ? tray : { ...previousTray, ...tray },
                    )
                  : (unit.tray ?? previous?.tray),
            }))
          : reportedUnits;

      for (const listener of listeners) listener();
    },
  };
}

export function getAMSTrayGroups(units?: AMSUnit[]) {
  if (!Array.isArray(units)) return [];

  return units.flatMap(({ tray }, unitIndex) => {
    if (!Array.isArray(tray) || !tray.length) return [];
    const unit = String.fromCharCode(65 + unitIndex);
    const slots = tray.map(({ id, tray_type, tray_color, remain }, index) => {
      const slot = Number(id);
      const slotNumber = Number.isInteger(slot) && slot >= 0 && slot < 16 ? slot + 1 : index + 1;
      const name = `${unit}${slotNumber}`;
      const material = tray_type || "Empty";
      const color =
        tray_color && /^[0-9a-f]{6}(?:[0-9a-f]{2})?$/i.test(tray_color) ? `#${tray_color.slice(0, 6)}` : undefined;
      return {
        name,
        material,
        color,
        tooltip: [name, material, color].filter(Boolean).join(" · "),
        remaining: typeof remain === "number" && remain >= 0 && remain <= 100 ? `${remain}%` : undefined,
      };
    });
    return [{ name: `AMS ${unit}`, slots }];
  });
}

export function getAMSTintColor(hex: string): Color.Dynamic {
  return { light: hex, dark: hex, adjustContrast: false };
}

type AMSTrayPreview = ReturnType<typeof getAMSTrayGroups>[number]["slots"][number];

export interface AMSPreviewRow {
  id: string;
  title: string;
  slots: AMSTrayPreview[];
}

const AMS_SLOTS_PER_PREVIEW = 4;

export function getAMSPreviewRows(ams?: AMSReport | null): AMSPreviewRow[] {
  return getAMSTrayGroups(ams?.ams).flatMap(({ name, slots }) => {
    if (slots.every(({ color, material }) => !color && material === "Empty")) {
      return [{ id: name, title: name, slots: [] }];
    }

    const rows: AMSPreviewRow[] = [];
    for (let offset = 0; offset < slots.length; offset += AMS_SLOTS_PER_PREVIEW) {
      const rowSlots = slots.slice(offset, offset + AMS_SLOTS_PER_PREVIEW);
      const title =
        slots.length > AMS_SLOTS_PER_PREVIEW
          ? `${name} · ${rowSlots[0].name}–${rowSlots[rowSlots.length - 1].name}`
          : name;
      rows.push({ id: `${name}-${offset}`, title, slots: rowSlots });
    }
    return rows;
  });
}
