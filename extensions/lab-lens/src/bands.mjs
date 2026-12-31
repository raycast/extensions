import { panelKey } from "./directory.mjs";
import { normalise, adultAge, classify } from "./measure.mjs";
import { gestational } from "./specialties.mjs";
import { children, pregnancy } from "./extended.mjs";
import { labs, convert, search, orderLab } from "./data.mjs";

const agePattern =
  /\b(\d+)\s*(years?|yrs?|y|months?|mos?|weeks?|wks?|days?|d)\b/g;
const duration = (n, u) =>
  u[0] === "d"
    ? [n, n]
    : u[0] === "w"
      ? [7 * n, 7 * n]
      : u[0] === "m"
        ? [28 * n, 31 * n]
        : [365 * n, 366 * n];
function age(n, u) {
  return { n: +n, kind: u[0], days: duration(+n, u) };
}
function compare(a, b) {
  if (a.kind === b.kind) return Math.sign(a.n - b.n);
  if ([a.kind, b.kind].every((k) => k === "y" || k === "m"))
    return Math.sign(
      a.n * (a.kind === "y" ? 12 : 1) - b.n * (b.kind === "y" ? 12 : 1),
    );
  return a.days[1] < b.days[0] ? -1 : a.days[0] > b.days[1] ? 1 : 0;
}
export function matchesBand(label, a) {
  if (!a || label === "All ages" || label === "Pediatric") return true;
  const s = label
    .replace("Under ", "<")
    .replace("Over ", ">")
    .toLowerCase()
    .replace(/\s*(?:·|\().*$/, "")
    .replace(/\s/g, "")
    .replaceAll("-", "–");
  const m = s.match(
    /^(<|>|≥)?(\d+)(\+)?(days?|weeks?|months?|years?)?(?:–(<?)(\d+)(days?|weeks?|months?|years?))?$/,
  );
  if (!m) return null;
  const [, op, n, plus, u, exclusive, end, v] = m;
  if (!u && !v) return null;
  const lo = compare(a, age(n, u || v));
  if (op === "<") return lo < 0;
  if (op === ">" && !end) return lo > 0;
  if (op === "≥" || plus) return lo >= 0;
  if (!end)
    return (
      lo === 0 &&
      (a.kind === u[0] || [a.kind, u[0]].every((k) => k === "y" || k === "m"))
    );
  const hi = compare(a, age(end, v));
  return (op === ">" ? lo > 0 : lo >= 0) && (exclusive ? hi < 0 : hi <= 0);
}
function matchesWeek(label, week) {
  if (week === null) return true;
  const band = label.match(/^Weeks? (\d+)(?:–(\d+))?$/);
  return !band || (week >= +band[1] && week <= +(band[2] || band[1]));
}

export function specialist(input) {
  const parsed = adultAge(normalise(input));
  let q = orderLab(parsed.input);
  if (
    parsed.age &&
    /\b(?:child|paeds|paediatric|pediatric|newborn|infant|neonate|baby|\d+\s*(?:years?|yrs?|y|months?|mos?|weeks?|wks?|days?|d))\b/.test(
      q,
    )
  )
    return {};
  if (["ogtt", "gtt", "gestational diabetes"].includes(q)) q += " pregnancy";
  if (
    /\b(pregnant|pregnancy|hcg|bhcg)\b/.test(q) &&
    /\d+\.\d+\s*(?:wk|week)/.test(q)
  )
    return { message: "Use whole gestational weeks for this table" };

  const weekMatch = q.match(/\b(\d+)\s*(?:weeks?|wks?)\b/);
  const gestWeek =
    weekMatch && /\b(pregnancy|pregnant|hcg|bhcg|beta-hcg)\b/.test(q)
      ? Number(weekMatch[1])
      : null;
  if (gestWeek !== null) {
    q = q.replace(weekMatch[0], " ").trim().replace(/\s+/g, " ");
    if (!/\b(?:pregnant|pregnancy)\b/.test(q)) q += " pregnancy";
  }
  const pregnancyTables = {
    ...pregnancy,
    ...Object.fromEntries(gestational.map((g) => [g.id, g])),
  };
  const child =
    /\b(child|paeds|paediatric|pediatric|newborn|infant|neonate|baby)\b/g;
  const gest = /\b(pregnant|pregnancy|trimester(?: [123])?|t[123])\b/g;
  const ages = [...q.matchAll(agePattern)],
    gests = [...q.matchAll(gest)];
  const preg = gests.length > 0,
    minor = !!ages.length || !!q.match(child);
  if (!preg && !minor) return null;
  const stage = gests.map((g) => g[0].match(/\d/)?.[0]).filter(Boolean);
  if (stage.length > 1 || (stage.length && gestWeek !== null)) return {};
  const candidates = preg ? [...labs, ...gestational] : labs;
  const choices = candidates
    .flatMap((l) =>
      l.keys.filter((k) => q.startsWith(k + " ")).map((k) => [l, k]),
    )
    .sort((a, b) => b[1].length - a[1].length);
  const panelSex = q.match(/\b(?:male|female|m|f)\b/g) || [];
  const panel = q
    .replace(agePattern, " ")
    .replace(gest, " ")
    .replace(child, " ")
    .replace(/\b(?:male|female|m|f)\b/g, " ")
    .trim()
    .replace(/\s+/g, " ");
  const keyForPanel = panelKey(panel);
  if ((keyForPanel || !choices.length) && !(preg && minor)) {
    if (
      ages.length > 1 ||
      panelSex.length > 1 ||
      (preg && panelSex[0]?.startsWith("m"))
    )
      return {};
    const table = preg ? pregnancyTables : children;
    const included = panel ? search(keyForPanel || panel).items : candidates;
    const supported = included.filter((lab) => table[lab.id]);
    const items = supported.filter((lab) =>
      table[lab.id].rows.some(([label]) => matchesWeek(label, gestWeek)),
    );
    if (supported.length && !items.length) {
      const bands = supported.flatMap((lab) =>
        table[lab.id].rows.map(([label]) => label.replace(/^Weeks? /, "")),
      );
      return {
        message: `No ranges for week ${gestWeek} · Available weeks: ${[...new Set(bands)].join(", ")}`,
      };
    }
    const context = [
      ...ages.map(([token]) => token),
      ...(q.match(child) || []),
      ...gests.map(([token]) => token),
      ...(gestWeek !== null ? [gestWeek + "wk"] : []),
      ...panelSex,
    ].join(" ");
    if (items.length)
      return {
        browse: items.map((lab) => ({ lab, query: lab.id + " " + context })),
        omitted: included.length - items.length,
      };
    if (keyForPanel) return {};
  }
  if (
    !choices.length ||
    (preg && minor) ||
    ages.length > 1 ||
    /\d\.\d+\s*(?:y|mo|wk|d)/.test(q)
  )
    return {};
  const [lab, key] = choices[0],
    id = lab.id;
  const group = (preg ? pregnancyTables : children)[id];
  if (!group) return {};
  let rest = q
    .slice(key.length)
    .replace(/=/g, "")
    .replace(agePattern, " ")
    .replace(child, " ")
    .replace(gest, " ")
    .trim();
  const sex = rest.match(/\b(male|female|m|f)\b/g) || [];
  if (sex.length > 1 || (preg && sex[0]?.startsWith("m"))) return {};
  rest = rest.replace(/\b(male|female|m|f)\b/, " ").trim();
  const a = ages.length ? age(ages[0][1], ages[0][2]) : null;
  if (a && compare(a, age(18, "years")) >= 0)
    return {
      message:
        "Age outside child lookup · Use the adult reference if appropriate",
    };
  let rows = group.rows.filter(([label]) => {
    if (!matchesWeek(label, gestWeek)) return false;
    if (stage.length && /^Trimester /.test(label))
      return label.includes(stage[0]);
    if (
      sex.length &&
      /· [MF]|\((fe)?male\)/.test(label) &&
      !label
        .toLowerCase()
        .match(new RegExp("· " + sex[0][0] + "$|\\(" + sex[0][0]))
    )
      return false;
    if (
      a &&
      id === "CSFProt" &&
      label === "Newborn" &&
      compare(a, age(1, "month")) > 0
    )
      return false;
    return preg || matchesBand(label, a) !== false;
  });
  if (!rows.length)
    return { message: "No published band for this age, week or sex" };
  let message =
    rows.length > 1 && a
      ? "Several bands may apply · Check the original report"
      : "Reference only · Check local guidance";
  if (gestWeek !== null && rows.some(([s]) => s.startsWith("Trimester "))) {
    message = "Trimester ranges only · Use t1, t2 or t3 instead of weeks";
    if (rest) return { message };
  }
  if (stage.length && rows.some(([s]) => s.startsWith("Week")))
    message = "Week-specific values only · No trimester interpolation";
  if (
    !group.exactAge &&
    rest &&
    !preg &&
    rows.length === 1 &&
    a &&
    matchesBand(rows[0][0], a) === true &&
    !/infant|newborn|baby|neonate/.test(q)
  ) {
    rest = rest.replace(/^(\S+\/\S+|%)\s+(\d+(?:\.\d+)?|\.\d+)$/, "$2 $1");
    const op = rest.match(/^[<>≤≥]/)?.[0] || "";
    const m = rest.slice(op.length).match(/^(\d+(?:\.\d+)?|\.\d+)\s*([^\s]*)$/);
    const n = m && convert({ ...lab, unit: group.unit }, +m[1], m[2]);
    const bounds = rows[0][1].match(
      /^(\d+(?:\.\d+)?)\s*[-–]\s*(\d+(?:\.\d+)?)$/,
    );
    if (!Number.isFinite(n))
      message = "Check the result and units · No comparison";
    else if (bounds) {
      const status = classify([+bounds[1], +bounds[2]], n, op);
      message = op + n + " " + group.unit + " · " + status;
    }
  }
  return { group, id, rows, message };
}
