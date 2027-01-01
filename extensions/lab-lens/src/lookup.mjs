import { contextual, contextCards, adultRows } from "./adult.mjs";
import { normalise, invalidWeek } from "./measure.mjs";
import { notification } from "./critical.mjs";
import { gestational } from "./specialties.mjs";
import { labs, search } from "./data.mjs";
import { specialist } from "./bands.mjs";
import { qualitative, resolveQual } from "./qualitative.mjs";
import { limits, threshold, specialistLimits } from "./critical.mjs";
const names = new Map();
for (const entry of [...qualitative, ...gestational, ...contextual, ...labs]) {
  for (const key of entry.keys) {
    const head = key.split(" ")[0];
    if (!names.has(head)) names.set(head, new Set());
    names.get(head).add(key);
  }
}
const dictionary = new Map(
  [...names].map(([key, values]) => [
    key,
    [...values].sort((a, b) => b.length - a.length),
  ]),
);
const failure = (title, detail) => ({
  title,
  detail,
  flag: "Check input",
  source: "Lab Results · No comparison",
  warning: true,
});
function qualCards({ item, state }) {
  const states = state ? [state] : ["positive", "negative", "indeterminate"];
  return states.map((s) => ({
    title: item.name,
    flag: s[0].toUpperCase() + s.slice(1),
    detail: item[s],
    source: new URL(item.url).hostname,
  }));
}
function criticalCards(q) {
  const query = q.replace(/^critical\b/, "").trim();
  if (query === "child" || query === "pregnancy")
    return specialistLimits
      .filter((t) => t.population === query)
      .map((t) => ({
        title: t.id,
        flag: t.label,
        source: t.source,
        detail:
          t.note +
          " Notification example only. Check current local policy, specimen validity and previous results.",
      }));
  const test = query ? search(query, contextual) : null;
  if (test?.error) return [failure("Check result and unit", test.error)];
  const inr = query.replace(/=/g, "").match(/^inr(?: (\d+(?:\.\d+)?))?$/);
  const value = inr ? (inr[1] ? +inr[1] : undefined) : test?.value;
  const key = inr ? "INR" : test?.items.length === 1 ? test.items[0].id : null;
  const matching = limits.filter((t) => !query || t.id === key);
  if (!matching.length)
    return [
      failure(
        "No applicable adult reporting limit",
        "Try critical, critical hb 74 or critical na 125. Check the reporting laboratory’s policy.",
      ),
    ];
  const menu = query
    ? []
    : ["child", "pregnancy"].map((k) => ({
        title: k === "child" ? "Pediatric limits" : "Pregnancy limits",
        query: "critical " + k,
        detail: "North West London Pathology · Reference only",
      }));
  return [
    ...menu,
    ...matching.map((t) => {
      const match = notification(t.id, value, test?.op);
      const hit = !!match?.flag.startsWith("Critical");
      const label = threshold(t);
      return {
        title:
          t.id +
          (value === undefined
            ? ""
            : " " + (test?.op || "") + value + " " + t.unit),
        flag: label,
        warning: hit,
        source: t.source,
        detail: [
          t.strict ? "South Tees" : "NWL daytime",
          hit
            ? "Meets the listed numerical limit. Confirm applicability and exceptions."
            : match
              ? "Bound overlaps this cutoff. No definite comparison."
              : value !== undefined
                ? "No match to this particular cutoff. Other urgent criteria may still apply."
                : "Adult laboratory notification limits.",
          t.note,
          t.scope,
          "This is not an assessment of clinical urgency.",
        ]
          .filter(Boolean)
          .join(" · "),
      };
    }),
  ];
}
function splitNames(q) {
  const pieces = [];
  for (const part of q.split(/[,;\n]+/)) {
    const tokens = part.trim().split(/\s+/);
    let start = 0,
      seen = false;
    for (let i = 0; i < tokens.length; i++) {
      const key = dictionary
        .get(tokens[i])
        ?.find((k) => tokens.slice(i, i + k.split(" ").length).join(" ") === k);
      if (!key) continue;

      if (
        key === "mg" &&
        seen &&
        /\d$/.test(tokens[i - 1]) &&
        !/^[=<>≤≥]?(?:\d|\.)/.test(tokens[i + 1] || "")
      )
        continue;
      if (seen) {
        pieces.push(tokens.slice(start, i).join(" "));
        start = i;
      }
      seen = true;
      i += key.split(" ").length - 1;
    }
    if (part.trim()) pieces.push(tokens.slice(start).join(" "));
  }
  return pieces;
}
const modifier =
  /\b(?:male|female|m|f|child|paeds|pediatric|paediatric|infant|newborn|baby|neonate|pregnant|pregnancy(?!\s+test\b)|trimester(?: [123])?|t[123]|\d+\s*(?:years?|yrs?|y|months?|mos?|weeks?|wks?|days?|d))\b/g;
function batch(parts, policy) {
  if (
    parts.some((x) =>
      /[+<>≤≥-]\d+\s*(years?|yrs?|y|months?|mos?|weeks?|wks?|days?|d)\b/.test(
        x,
      ),
    )
  )
    return [failure("Check age", "Use an exact unsigned age.")];
  if (
    parts.some(
      (p) => parseInt(p.match(/\b\d+\s*(?:years?|yrs?|y)\b/)?.[0], 10) > 120,
    )
  )
    return [failure("Check age", "Supported ages are up to 120 years.")];
  const weekPattern = /\b\d+\s*(?:weeks?|wks?)\b/g;
  const entries = parts.map((part) => {
    const gestationalContext =
      /\b(?:hcg|bhcg|pregnant|pregnancy|trimester|t[123])\b/.test(part) &&
      !/\burine hcg\b/.test(part);
    const weeks = part.match(weekPattern) || [];
    const week = gestationalContext ? weeks[0] : undefined;
    return { text: week ? part.replace(weekPattern, " ") : part, week, weeks };
  });
  const gestationalWeek = entries.find((entry) => entry.week)?.week;
  if (gestationalWeek) {
    const weeks = entries.flatMap((entry) => entry.weeks);
    if (
      entries.some(({ week, weeks }) => weeks.length > (week ? 1 : 0)) ||
      new Set(weeks.map((token) => parseInt(token, 10))).size > 1
    )
      return [
        failure(
          "Conflicting weeks",
          "Use one gestational week and enter infant results separately.",
        ),
      ];
  }
  const found = entries.flatMap(({ text }) => text.match(modifier) || []);
  const sexes = new Set(
    found.filter((x) => /^(?:male|female|m|f)$/.test(x)).map((x) => x[0]),
  );
  const context = [
    ...new Set(found.filter((x) => !/^(?:male|female|m|f)$/.test(x))),
  ];
  if (sexes.size > 1 || context.filter((x) => /^\d/.test(x)).length > 1)
    return [
      failure(
        "Conflicting age or sex",
        "Enter results for one person at a time.",
      ),
    ];
  const shared = [...sexes, ...context].join(" ");
  if (parts.some((p) => /\d+\.\d+\s*(?:y|mo|wk|d)/.test(p)))
    return [
      failure(
        "Check age",
        "Use a whole number of years, months, weeks or days.",
      ),
    ];
  const sharedWeek = context.some((token) =>
    ["pregnant", "pregnancy"].includes(token),
  )
    ? gestationalWeek
    : undefined;
  return entries.flatMap(({ text: part, week = sharedWeek }) => {
    const query = part.replace(modifier, " ").trim().replace(/\s+/g, " ");
    const qual = resolveQual(query);
    if (qual?.state) return qualCards(qual);
    const modifiers = week
      ? [
          ...sexes,
          ...context.filter(
            (x) => !/^\d+\s*(?:years?|yrs?|y)$/.test(x) || parseInt(x, 10) < 18,
          ),
        ].join(" ")
      : shared;
    const input = [query, week, modifiers].filter(Boolean).join(" ");
    const special = specialist(input);
    if (special) {
      if (!special.rows)
        return [
          failure(
            query,
            special.message ||
              "No matching specialist table. Adult ranges withheld.",
          ),
        ];
      return special.rows.map(([label, v]) => ({
        title: special.id + " · " + label,
        detail: query + " · " + special.message,
        flag: v + (/\d/.test(v) ? " " + special.group.unit : ""),
        source: special.group.source,
        warning: / · (Low|High)(?: · |$)/.test(special.message),
      }));
    }
    const extra = contextCards(input, policy);
    if (extra) return extra;
    const result = search(input);
    if (result.error || result.value === undefined || result.items.length !== 1)
      return [
        failure(
          query,
          result.error ||
            "Enter one recognized test followed by a value and optional unit.",
        ),
      ];
    const l = result.items[0];
    return adultRows(l, result, policy).map((r) => ({
      title: l.id + "  " + (result.op || "") + result.value + " " + l.unit,
      population: r.label,
      range: r.range,
      detail: [r.label, r.range, r.notification?.detail]
        .filter(Boolean)
        .join(" · "),
      flag: r.status,
      source: l.source,
      warning:
        !!r.notification ||
        ["Low", "High", "At or above limit"].includes(r.status),
    }));
  });
}
export function lookupLab(input, policy = "both") {
  if (/[<>≤≥]\s+=|[≤≥]=|=\s*=/.test(input))
    return {
      heading: "Check input",
      cards: [
        failure(
          "Invalid inequality",
          "Use =, <, >, ≤, ≥, <= or >= immediately before the result.",
        ),
      ],
    };
  const q = normalise(input)
    .toLowerCase()
    .trim()
    .replace(/[ \t]+/g, " ")
    .trim();
  if (!q) return null;
  if (invalidWeek(q))
    return {
      heading: "Check input",
      cards: [failure("Check age", "Use a whole, unsigned number of weeks.")],
    };
  if (
    /\b\d+\s*(?:weeks?|wks?)\b/.test(q) &&
    /\b(?:trimester|t[123])\b/.test(q)
  )
    return {
      heading: "Check input",
      cards: [
        failure("Conflicting timing", "Enter either a week or a trimester."),
      ],
    };
  if (q.includes("critical") && !q.startsWith("critical"))
    return {
      heading: "Reporting policies",
      cards: [failure("Start with critical", "For example, critical hb 74.")],
    };
  if (q.startsWith("critical") && /\d\s*,\s*\d/.test(q))
    return {
      heading: "Reporting policies",
      cards: [failure("Ambiguous comma", "Use a decimal point.")],
    };
  if (
    ["hep b", "hepatitis b", "hbv", "hep c", "hepatitis c", "hcv", "ebv"].some(
      (k) => q === k || q.startsWith(k + " "),
    ) &&
    !resolveQual(q) &&
    splitNames(q).length === 1
  ) {
    const prefix = q.startsWith("ebv")
      ? "EBV"
      : /^(hcv|hep(?:atitis)? c)/.test(q)
        ? "HCV"
        : "HBV";
    const group = qualitative.filter((x) =>
      prefix === "EBV"
        ? x.name.startsWith("EBV")
        : prefix === "HCV"
          ? /Hepatitis C|HCV/.test(x.name)
          : /HBs|HBc/.test(x.name),
    );
    return {
      heading: "Choose the exact marker · " + prefix,
      cards: group.map((x) => ({
        title: x.name,
        query: "qualitative " + x.name.toLowerCase(),
        source: new URL(x.url).hostname,
        detail: "Check the assay on the report",
      })),
    };
  }
  if (/\d\s*,\s*\d/.test(q))
    return {
      heading: "Check number formatting",
      cards: [
        failure(
          "Ambiguous comma",
          "Use a decimal point and include a test name for every result.",
        ),
      ],
    };
  if (q.startsWith("qualitative ")) {
    const x = resolveQual(q.slice(12));
    if (x)
      return {
        heading: "Qualitative interpretation · Check the full report",
        cards: qualCards(x),
      };
  }
  if (/^critical\b/.test(q))
    return {
      heading:
        q === "critical child" || q === "critical pregnancy"
          ? "Specialist limits · NWL daytime policy v2.9"
          : "Adult reporting limits · Local policies only",
      cards: criticalCards(q),
    };
  if (q === "qualitative")
    return {
      heading: "Qualitative tests",
      cards: qualitative.map((x) => ({
        title: x.name,
        query: "qualitative " + x.name.toLowerCase(),
        source: new URL(x.url).hostname,
        detail: "Browse reported outcomes",
      })),
    };
  const qual = resolveQual(q);
  if (qual && (qual.state || !labs.some((l) => l.keys.includes(q))))
    return {
      heading: "Qualitative interpretation · Check the full report",
      cards: qualCards(qual),
    };
  const parts = splitNames(q);
  if (parts.length > 1)
    return {
      heading: "Multiple results · One person · Shared sex and age",
      cards:
        parts.length > 50
          ? [failure("Too many entries", "Use at most 50 entries per lookup.")]
          : batch(parts, policy),
    };
  if (!specialist(q)) {
    const extra = contextCards(q, policy);
    if (extra) return { heading: "Context-specific comparison", cards: extra };
  }
  if (!qual && q.length >= 2 && !/\d/.test(q)) {
    const suggestions = qualitative.filter((x) =>
      x.keys.some((k) => k.startsWith(q)),
    );
    if (suggestions.length && !search(q).items.length && !specialist(q))
      return {
        heading: "Qualitative tests",
        cards: suggestions.map((x) => ({
          title: x.name,
          query: "qualitative " + x.name.toLowerCase(),
          detail: "Browse reported outcomes",
          source: new URL(x.url).hostname,
        })),
      };
  }
  return null;
}
