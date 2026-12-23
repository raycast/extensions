import React, { useEffect, useState } from "react";
import {
  List,
  ActionPanel,
  Action,
  Detail,
  Icon,
  LocalStorage,
  openExtensionPreferences,
} from "@raycast/api";
const key = "medlens-pins";
export const settings = (
  <Action
    title="Lab Results Preferences"
    icon={Icon.Gear}
    onAction={openExtensionPreferences}
    shortcut={{ modifiers: ["cmd", "shift"], key: "," }}
  />
);

const about = (
  <Detail
    markdown={`# Lab Results
Educational prototype. No patient identifiers or clinical use.

### Lab searches
Set the alias lab in Raycast to type lab followed by a space and your example. Press Return to open results. Try hb 100 mcv 80, ana positive, critical na, panels, hb m 90, hb 5y 110, cr 1 mg/dL or tsh t2. Use y, mo, wk or d for age, and t1, t2 or t3 for trimesters. A number alone means a result in the displayed unit. Enter multiple results as test-value pairs for one person. Age and sex apply to every entry. Try crp <5, esr m 55y 12 or k 6.8. Red shows a named adult notification cutoff. Inspect the reference for exceptions. Change the example policies in Preferences. Absence of a flag never establishes safety. Shared age cutoffs can show more than one band. Pregnancy tables and context notes are reference only. Check the original report for assay, unit, age and specimen.

### Clinical Calculators
Try bmi 80kg 180cm, egfr 60 m 90 or map 120/80. Check the displayed formula, units and exclusions before comparing examples.

### Privacy
Lookups run offline. Favorites store only test names and identifiers. Copying a result puts it on the system clipboard. Use fictional examples only.
`}
  />
);
function readPins(raw) {
  try {
    const stored = JSON.parse(raw);
    return Array.isArray(stored)
      ? stored.filter(
          (p) =>
            p &&
            typeof p.k === "string" &&
            typeof p.id === "string" &&
            typeof p.title === "string",
        )
      : [];
  } catch {
    return [];
  }
}
export function useFavourites(category, set) {
  const [pins, save] = useState([]);

  useEffect(() => {
    let active = true;
    LocalStorage.getItem(key)
      .then((v) => {
        if (active) save(readPins(v));
      })
      .catch(() => {
        if (active) save([]);
      });
    return () => {
      active = false;
    };
  }, []);
  const favourites = pins.filter((p) => p.k === category);

  function extras(k, id, title) {
    const match = (p) => p.k === k && p.id === id;
    const pinned = pins.some(match);
    return (
      <ActionPanel.Section>
        {id && (
          <Action
            title={pinned ? "Remove From Favourites" : "Add to Favourites"}
            icon={Icon.Star}
            shortcut={{ modifiers: ["cmd", "shift"], key: "f" }}
            onAction={async () => {
              const next = pinned
                ? pins.filter((p) => !match(p))
                : [
                    ...pins,
                    {
                      k,
                      id,
                      title,
                    },
                  ];
              await LocalStorage.setItem(key, JSON.stringify(next));
              save(next);
            }}
          />
        )}
        <Action.Push title="Search Help and Limits" target={about} />
        {settings}
      </ActionPanel.Section>
    );
  }
  function jump(k, id, title) {
    return (
      <List.Item
        key={k + id}
        title={title}
        icon={Icon.Star}
        actions={
          <ActionPanel>
            <Action title="Open" onAction={() => set(id)} />
            {extras(k, id, title)}
          </ActionPanel>
        }
      />
    );
  }
  return { favourites, extras, jump };
}
