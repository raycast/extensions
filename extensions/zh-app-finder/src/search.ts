import { Mapping, matchesTarget } from "./mappings";
import { pinyin } from "pinyin-pro";
import { App, stem } from "./scan";
import { Info, categories, defaultInfo } from "./catalog";
export type Row = App & { info: Info; source: string; discoveredAt?: number };
const norm = (s: string) =>
  s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}+#]+/gu, "");
function fields(words: string[], weight: number) {
  return [...new Set(words.filter(Boolean))].map((word) => {
    const value = norm(word);
    const parts = /\p{Script=Han}/u.test(value)
      ? pinyin(value, { type: "array", toneType: "none", nonZh: "consecutive" })
      : [];
    return {
      value,
      weight,
      py: parts.join(""),
      abbr: parts.map((x) => x[0]).join(""),
    };
  });
}
export function indexRow(row: Row) {
  const { info, localizedName, name, path } = row;
  const base = defaultInfo(row);
  const group = categories[info.cat];
  return {
    row,
    group,
    fields: [
      ...fields([name, stem(path), localizedName || "", info.zh, base.zh], 100),
      ...fields([...info.tags, ...base.tags], 85),
      ...fields(group.split("/"), 64),
      ...fields([info.desc, base.cat === "other" ? "" : base.desc], 58),
    ],
  };
}
type Indexed = ReturnType<typeof indexRow>;
function match(item: Indexed, q: string) {
  let best = 0;
  for (const { value, weight, py, abbr } of item.fields) {
    if (!value) continue;
    if (value === q) best = Math.max(best, weight + 25);
    else if (value.includes(q))
      best = Math.max(best, weight + (value.startsWith(q) ? 8 : 0));
    else if (q.length >= 2 && (py.includes(q) || abbr.includes(q)))
      best = Math.max(best, weight * 0.56 + (py === q || abbr === q ? 16 : 0));
    else if (q.length >= 2 && /\p{Script=Han}/u.test(q)) {
      // Match short gaps inside one phrase, never across unrelated tags.
      for (
        let start = value.indexOf(q[0]);
        start >= 0;
        start = value.indexOf(q[0], start + 1)
      ) {
        let pos = start;
        for (let i = 1; i < q.length; i++) {
          pos = value.indexOf(q[i], pos + 1);
          if (pos < 0 || pos - start - i > 3) {
            pos = -1;
            break;
          }
        }
        if (pos >= 0) {
          best = Math.max(best, weight * 0.43);
          break;
        }
      }
    }
  }
  return best;
}
export function recent(row: Row, now = Date.now()) {
  return (
    !!row.discoveredAt &&
    row.discoveredAt <= now &&
    now - row.discoveredAt < 7 * 86400000
  );
}
export function search(
  items: Indexed[],
  input: string,
  filter = "",
  mapping?: Mapping,
) {
  const tokens = input.split(/\s+/).map(norm).filter(Boolean);
  const recentOnly = ["新装", "新安装", "最近新增"].includes(tokens[0]);
  if (recentOnly) tokens.shift();
  const results = [];
  const pinned =
    mapping && items.find(({ row }) => matchesTarget(mapping, row));
  if (mapping && !pinned) return [];
  if (pinned) results.push({ ...pinned, score: Infinity });
  for (const item of items) {
    if (item === pinned) continue;
    if (filter && item.group !== filter && !item.group.startsWith(filter + "/"))
      continue;
    if (recentOnly && !recent(item.row)) continue;
    const scores = tokens.map((t) => match(item, t));
    if (scores.includes(0)) continue;
    results.push({ ...item, score: scores.reduce((a, b) => a + b, 0) });
  }
  return results.sort(
    (a, b) =>
      b.score - a.score ||
      (recentOnly
        ? (b.row.discoveredAt || 0) - (a.row.discoveredAt || 0)
        : 0) ||
      a.row.name.localeCompare(b.row.name, "zh-Hans-CN"),
  );
}
