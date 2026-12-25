import { references, contextNotes } from "./references.mjs";
import { classify, relation } from "./measure.mjs";
import { notification } from "./critical.mjs";
import { rows, search } from "./data.mjs";

export const contextual = [
  [
    "ESR",
    "mm/h",
    ["erythrocyte sedimentation rate"],
    [
      [18, 50, [1, 7], [3, 9]],
      [50, 120, [2, 10], [5, 15]],
    ],
  ],
  [
    "LH",
    "U/L",
    ["luteinising hormone", "luteinizing hormone"],
    [
      [18, 69, [1.5, 9.3]],
      [71, 120, [3.1, 34.6]],
    ],
  ],
  [
    "SHBG",
    "nmol/L",
    ["sex hormone binding globulin"],
    [
      [18, 49, [14.6, 94.6]],
      [51, 120, [21.6, 113.3]],
    ],
  ],
  [
    "PSA",
    "µg/L",
    ["total psa", "prostate specific antigen"],
    [
      [40, 49, 2.5],
      [50, 59, 3.5],
      [60, 69, 4.5],
      [70, 79, 6.5],
    ],
  ],
  [
    "INR",
    "ratio",
    ["international normalised ratio", "international normalized ratio"],
    [],
  ],
].map(([id, unit, aliases, bands]) => ({
  id,
  unit,
  keys: [id.toLowerCase(), ...aliases],
  bands,
  url: references.find((r) => r[0] === "lab" && r[1] === id)[3],
}));

export function contextCards(q, policy) {
  if (
    !contextual.some((l) =>
      l.keys.some((k) => (" " + q + " ").includes(" " + k + " ")),
    )
  )
    return;
  const { items, value, op = "", sex, age, error } = search(q, contextual);
  if (error)
    return [{ title: q, flag: "Check input", detail: error, warning: true }];
  const lab = items[0];
  if (!lab?.bands || (value === undefined && !age)) return;
  const { id, unit, url, bands } = lab;
  const title =
    id +
    (value === undefined ? "" : "  " + op + value + " " + unit) +
    (age ? " · " + age + "y" : "");
  const source = new URL(url).hostname;
  const note = {
    title: !age && id !== "INR" ? id : title,
    source,
    flag: "Reference only",
    detail: contextNotes[id],
  };
  if (id === "INR") {
    const n = notification(id, value, op, policy);
    return [
      n
        ? {
            title,
            source,
            population: "Adult",
            flag: n.flag,
            warning: true,
            detail: n.detail + " · " + note.detail,
          }
        : note,
    ];
  }
  const matches = bands.filter(([start, end]) => age >= start && age <= end);
  if (
    matches.length !== 1 ||
    (["LH", "SHBG"].includes(id) && sex !== "m") ||
    (id === "PSA" && sex === "f")
  )
    return [
      {
        ...note,
        detail:
          (!age
            ? "Enter age in years. "
            : matches.length !== 1
              ? "No unique age band. "
              : "Sex or reproductive context required. ") + note.detail,
      },
    ];
  const [start, end, m, f] = matches[0];
  const band = start + "–" + (end === 120 ? "120" : end) + "y";
  if (id === "PSA") {
    const flag =
      value === undefined
        ? "Age threshold"
        : {
            yes: "Above threshold",
            no: "At or below threshold",
            maybe: "Indeterminate",
          }[relation(value, op, m, false, false)];
    return [
      {
        title,
        source,
        flag,
        warning: flag === "Above threshold",
        detail:
          band +
          " · >" +
          m +
          " µg/L · Total PSA threshold only. Does not establish or exclude cancer.",
      },
    ];
  }
  return (sex ? [sex] : ["m", "f"]).map((s) => {
    const bounds = s === "m" ? m : f;
    const flag = classify(bounds, value, op);
    return {
      title,
      source,
      flag,
      warning: ["High", "Low"].includes(flag),
      detail:
        (s === "m" ? "Male" : "Female") +
        " · " +
        band +
        " · " +
        bounds.join("–") +
        " " +
        unit,
    };
  });
}

export function adultRows(lab, result, policy) {
  const { sex, value, age, op } = result;
  const n = notification(lab.id, value, op, policy);
  return rows(lab, sex, value, op).map((row) => ({
    ...row,
    label: row.label + (age ? " · " + age + "y" : ""),
    status: n?.flag.startsWith("Critical ") ? n.flag : row.status,
    notification: n
      ? { ...n, detail: n.detail + " · Interval comparison: " + row.status }
      : null,
  }));
}
