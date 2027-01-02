import splitGraphemes from "graphemesplit";

type Text = string | string[];
type Ref = { index: number; key: number };
type Field = { text: Text; mask: number; refs: Ref[] };
type Match = Ref & { errors: number; start: number; diff: number };

// The index lives only as long as its mounted vault.
export default function createVaultSearch<T>(items: T[], keysForItem: (item: T) => string[]) {
  function normalize(value: string): Text {
    const text = value.toLocaleLowerCase().trim().replace(/\s+/g, " ");
    if (!/[\u0100-\uffff]/.test(text)) return text;
    return splitGraphemes(text).map((ch) => ch.normalize());
  }

  // Missing bits give a lower bound on edits. Collisions only cause extra work.
  function maskFor(text: Text) {
    let mask = 0;
    for (let i = 0; i < text.length; i++) mask |= 1 << (text[i]!.charCodeAt(0) & 31);
    return mask;
  }

  function tooManyMissing(bits: number, allowed: number) {
    while (bits && allowed-- > 0) bits &= bits - 1;
    return bits !== 0;
  }

  // One bit per distinct field, grouped by adjacent character pairs.
  // Hash collisions admit additional candidates and never discard a hit.
  const fields: Field[] = [];
  let pairs: Uint32Array;
  function pair(a: string, b: string) {
    return ((a.charCodeAt(0) & 31) << 5) | (b.charCodeAt(0) & 31);
  }

  function buildIndex() {
    const byValue = new Map<string, Field>();
    items.forEach((item, index) => {
      keysForItem(item).forEach((value, key) => {
        let field = byValue.get(value);
        if (!field) {
          const text = normalize(value);
          field = { text, mask: maskFor(text), refs: [] };
          fields.push(field);
          byValue.set(value, field);
        }
        field.refs.push({ index, key });
      });
    });
    const blocks = Math.ceil(fields.length / 32);
    pairs = new Uint32Array(1024 * blocks);
    fields.forEach(({ text }, i) => {
      for (let j = 1; j < text.length; j++) {
        const bucket = pair(text[j - 1]!, text[j]!);
        pairs[bucket * blocks + (i >>> 5)]! |= 1 << (i & 31);
      }
    });
  }

  function candidates(query: Text, allowed: number) {
    const blocks = pairs.length / 1024;
    const bits = new Uint32Array(blocks);
    if (query.length < 2) return bits.fill(0xffffffff);
    function include(a: string, b: string) {
      const offset = pair(a, b) * blocks;
      for (let i = 0; i < blocks; i++) bits[i]! |= pairs[offset + i]!;
    }
    // With k edits one of k+1 disjoint chunks must survive, unless an
    // adjacent swap crosses a chunk boundary. Include those reversed pairs.
    for (let i = 0; i <= allowed; i++) {
      const start = Math.floor((i * query.length) / (allowed + 1));
      include(query[start]!, query[start + 1]!);
      if (start) include(query[start]!, query[start - 1]!);
    }
    return bits;
  }

  function compare(a: Match, b: Match) {
    return a.errors - b.errors || a.start - b.start || a.key - b.key || a.diff - b.diff || a.index - b.index;
  }

  return function search(input: string): T[] {
    const query = normalize(input);
    if (!query.length) return input ? [] : items;
    // Do no indexing at all when opening the command or refreshing an empty search.
    if (!pairs) buildIndex();
    const allowed = Math.floor(query.length * 0.3);
    const mask = maskFor(query);
    const matches = [];
    const best = new Array<Match>(items.length);
    // With one allowed edit at least one half remains intact, except when
    // adjacent characters swap across the split.
    const half = Math.floor(query.length / 2);
    const left = typeof query === "string" ? query.slice(0, half) : "",
      right = typeof query === "string" ? query.slice(half) : "";
    const swapped =
      allowed === 1 && typeof query === "string"
        ? left.slice(0, -1) + right[0] + left.slice(-1) + right.slice(1)
        : null;
    let matrix: Uint32Array[], starts: Uint32Array[];
    let width = 0;

    // Same substring edit distance, adjacent transpositions and tie breaking as
    // fast-fuzzy's Sellers/Damerau mode. Reuse storage across candidate fields.
    function score(field: Field) {
      const text = field.text;
      if (text.length < query.length - allowed) return;
      if (typeof text === "string" && typeof query === "string") {
        const start = text.indexOf(query);
        if (start >= 0) return { errors: 0, start };
        if (!allowed) return;
        if (swapped && !text.includes(left) && !text.includes(right) && !text.includes(swapped)) return;
      }
      if (tooManyMissing(mask & ~field.mask, allowed)) return;
      if (text.length >= width) {
        width = text.length + 1;
        matrix = Array.from({ length: 3 }, () => new Uint32Array(width));
        starts = Array.from({ length: 2 }, () => new Uint32Array(width));
      }
      matrix[0]!.fill(0);
      for (let j = 0; j <= text.length; j++) starts[0]![j] = j;
      let previousMin = 0;
      for (let i = 1; i <= query.length; i++) {
        const row = matrix[i % 3]!,
          prev = matrix[(i - 1) % 3]!;
        const start = starts[i % 2]!,
          prevStart = starts[(i - 1) % 2]!;
        row[0] = i;
        let rowMin = i;
        for (let j = 1; j <= text.length; j++) {
          const cost = query[i - 1] === text[j - 1] ? 0 : 1;
          let distance = Math.min(row[j - 1]! + 1, prev[j]! + 1, prev[j - 1]! + cost);
          if (i > 1 && j > 1 && query[i - 1] === text[j - 2] && query[i - 2] === text[j - 1]) {
            distance = Math.min(distance, matrix[(i - 2) % 3]![j - 2]! + cost);
          }
          row[j] = distance;
          rowMin = Math.min(rowMin, distance);
          // Carry the start position instead of retaining a full traceback matrix.
          const left = row[j - 1]!,
            up = prev[j]!,
            diagonal = prev[j - 1]!;
          start[j] =
            diagonal <= left && diagonal <= up ? prevStart[j - 1]! : up <= left ? prevStart[j]! : start[j - 1]!;
        }
        // A transposition can skip one row. Once both are over budget no later row can match.
        if (rowMin > allowed && previousMin > allowed) return;
        previousMin = rowMin;
      }
      const last = matrix[query.length % 3]!;
      let end = 0;
      for (let j = 1; j <= text.length; j++) if (last[j]! < last[end]!) end = j;
      if (last[end]! > allowed) return;
      return { errors: last[end]!, start: starts[query.length % 2]![end]! };
    }

    const bits = candidates(query, allowed);
    for (let block = 0; block < bits.length; block++) {
      let word = bits[block]!;
      while (word) {
        const id = block * 32 + 31 - Math.clz32(word & -word);
        word &= word - 1;
        if (id >= fields.length) break;
        const field = fields[id]!;
        const result = score(field);
        if (!result) continue;
        const diff = Math.abs(field.text.length - query.length);
        for (const { index, key } of field.refs) {
          const candidate = { index, key, diff, errors: result.errors, start: result.start };
          if (!best[index] || compare(candidate, best[index]) < 0) best[index] = candidate;
        }
      }
    }
    for (const hit of best) if (hit) matches.push(hit);
    return matches.sort(compare).map((hit) => items[hit.index]!);
  };
}
