export type Operation = {
  path: string;
  risk: string;
  /** What it costs on Corsair's own key, like "free" or "2 credits". */
  cost?: string;
  description: string;
  needs?: string;
  input?: string;
};

const LINE = /^([\w-]+(?:\.[\w-]+)+)\s+\[([^\]]+)\](?:\s+(.*?))??(?:\s{2}needs (.*))?$/;

/**
 * list_operations answers in text: a line per action, `path  [risk; cost]  description`, where the cost and the
 * description may be missing. With a search, each matching action's path and its input block follow.
 */
export function parseOperations(text: string): Operation[] {
  const ops = new Map<string, Operation>();
  let current: Operation | undefined;
  let input: string[] | undefined;
  for (const line of text.split("\n")) {
    if (input) {
      input.push(line);
      if (line === "}") {
        if (current) current.input = input.join("\n");
        input = undefined;
        current = undefined;
      }
      continue;
    }
    const m = line.trim().match(LINE);
    if (m) {
      const [risk, cost] = m[2].split(";").map((part) => part.trim());
      ops.set(m[1], {
        path: m[1],
        risk,
        cost: cost || undefined,
        description: (m[3] ?? "").trim(),
        needs: m[4]?.trim(),
      });
    } else if (ops.has(line.trim())) {
      current = ops.get(line.trim());
    } else if (current && line.startsWith("input {")) {
      if (line.trimEnd().endsWith("}")) current.input = line;
      else input = [line];
    }
  }
  return [...ops.values()];
}
