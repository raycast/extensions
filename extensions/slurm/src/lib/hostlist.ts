// Slurm hostlist expansion: "gpu[01-02,05],cpu7" → ["gpu01", "gpu02", "gpu05", "cpu7"].
// Lives in its own module (no imports) because both the UI and demo.ts need it,
// and demo.ts can't reach slurm.ts — ssh.ts already imports demo.ts, so that
// would close a require cycle.

export function expandHostlist(hl: string): string[] {
  if (!hl) return [];
  const out: string[] = [];
  for (const piece of splitTopLevel(hl, ",")) {
    const trimmed = piece.trim();
    if (!trimmed) continue;
    const m = /^([^[]*)\[([^\]]+)\](.*)$/.exec(trimmed);
    if (!m) {
      out.push(trimmed);
      continue;
    }
    const [, prefix, ranges, suffix] = m;
    // The suffix may hold further bracket groups ("rack[1-2]n[01-04]"):
    // expand it too and combine.
    const tails = suffix.includes("[") ? expandHostlist(suffix) : [suffix];
    for (const r of ranges.split(",")) {
      const rm = /^(\d+)(?:-(\d+))?$/.exec(r.trim());
      if (!rm) continue;
      const start = Number(rm[1]);
      const end = rm[2] ? Number(rm[2]) : start;
      const width = rm[1].length;
      for (let i = start; i <= end; i++) {
        for (const tail of tails) out.push(`${prefix}${String(i).padStart(width, "0")}${tail}`);
      }
    }
  }
  return out;
}

// Split on `sep`, ignoring separators inside a "[...]" range group.
function splitTopLevel(s: string, sep: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === "[") depth++;
    else if (c === "]") depth--;
    else if (c === sep && depth === 0) {
      out.push(s.slice(start, i));
      start = i + 1;
    }
  }
  out.push(s.slice(start));
  return out;
}

// The inverse: ["gpu01", "gpu02", "gpu03", "gpu05", "cpu7"] → "gpu[01-03,05],cpu7".
// Groups by the non-numeric prefix, in first-appearance order. A run only
// continues while the next name is exactly the previous number + 1 at the same
// zero-padding (or a natural carry, 09 → 10), so expandHostlist round-trips it.
export function compressHostlist(names: string[]): string {
  const groups = new Map<string, string[]>();
  const tokens: string[] = []; // prefixes (as "\0prefix") and literal names, in order
  for (const name of new Set(names)) {
    const m = /^(.*?)(\d+)$/.exec(name);
    if (!m) {
      tokens.push(name);
      continue;
    }
    const [, prefix, digits] = m;
    let g = groups.get(prefix);
    if (!g) {
      groups.set(prefix, (g = []));
      tokens.push(`\0${prefix}`);
    }
    g.push(digits);
  }
  return tokens
    .map((tok) => {
      if (!tok.startsWith("\0")) return tok;
      const prefix = tok.slice(1);
      const nums = groups.get(prefix)!.sort((a, b) => Number(a) - Number(b) || a.length - b.length);
      const ranges: string[] = [];
      let start = nums[0];
      let prev = nums[0];
      for (const d of nums.slice(1).concat([""])) {
        if (d && d === String(Number(prev) + 1).padStart(prev.length, "0")) {
          prev = d;
          continue;
        }
        ranges.push(start === prev ? start : `${start}-${prev}`);
        start = prev = d;
      }
      return nums.length === 1 ? `${prefix}${nums[0]}` : `${prefix}[${ranges.join(",")}]`;
    })
    .join(",");
}
