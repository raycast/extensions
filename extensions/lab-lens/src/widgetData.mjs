import { labs, rows, search } from "./data.mjs";
import { panelKey } from "./directory.mjs";
import { references } from "./references.mjs";
import { qualitative } from "./qualitative.mjs";

export const widgetKey = "adult-range-tests";

const presets = {
  core: ["fbc"],
  renal: ["Na", "K", "Urea", "Cr", "Cl"],
  liver: ["ALP", "Alb", "Bili", "ALT", "AST", "GGT"],
  thyroid: ["TSH", "FT4", "FT3"],
};

export function widgetRows(panel, customTests = "") {
  const entries =
    panel === "custom"
      ? (customTests || "")
          .split(/[,;\n]/)
          .map((x) => x.trim().toLowerCase().replace(/\s+/g, " "))
          .filter(Boolean)
      : (presets[panel] || presets.core).map((id) => id.toLowerCase());
  const items = new Map();
  function addLab(lab) {
    for (const row of rows(lab)) {
      const title =
        lab.id + (lab.f ? (row.label === "Adult male" ? " M" : " F") : "");
      items.set(title, {
        title,
        subtitle: (lab.guide ? "Guide · " : "") + row.range,
        test: lab.id,
      });
    }
  }
  for (const [index, key] of entries.entries()) {
    const lab = labs.find((x) => x.keys.includes(key));
    if (lab) {
      addLab(lab);
      continue;
    }
    const group = panelKey(key);
    if (group) {
      const members = search(group).items?.filter(Boolean);
      if (members?.length) {
        members.forEach(addLab);
        continue;
      }
    }
    const note =
      references.find(([, name]) => name.toLowerCase() === key) ||
      references.find(([, , , , aliases]) => aliases === key);
    const topic = qualitative.find((x) => x.keys.includes(key));
    const name = note?.[1] || topic?.name;
    if (name) {
      items.set(name, {
        title: name,
        subtitle: note ? "View reference" : "Qualitative · View guide",
        test: name,
      });
    } else {
      const title = "Check item " + (index + 1);
      items.set(title, {
        title,
        subtitle: "Unknown test · Edit custom tests",
      });
    }
  }
  if (!items.size)
    return [
      {
        title: "Add tests",
        subtitle: "Custom tests · Hb, Na, TSH",
      },
    ];
  return [...items.values()];
}
