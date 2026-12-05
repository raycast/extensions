export type Operation = { path: string; risk: string; description: string; needs?: string; input?: string };

const LINE = /^(\S+\.api\.\S+|\S+\.\S+)\s+\[([a-z-]+)\]\s+(.*?)(?:\s{2}needs (.*))?$/;

// list_operations answers in text: one line per action, then (with a search) each action's input block.
export function parseOperations(text: string): Operation[] {
  const ops = new Map<string, Operation>();
  for (const line of text.split("\n")) {
    const m = line.trim().match(LINE);
    if (m) ops.set(m[1], { path: m[1], risk: m[2], description: m[3].trim(), needs: m[4]?.trim() });
  }
  // Each detailed action is its path and description, a blank line, then its input block.
  let current: Operation | undefined;
  for (const block of text.split(/\n\s*\n/)) {
    const lines = block.trim().split("\n");
    const head = lines[0]?.trim() ?? "";
    if (ops.has(head) && lines.length <= 2) current = ops.get(head);
    else if (head.startsWith("input") && current) {
      current.input = block.trim();
      current = undefined;
    }
  }
  return [...ops.values()];
}
