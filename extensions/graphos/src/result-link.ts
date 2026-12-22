import { createDeeplink } from "@raycast/utils";

type Result = {
  view: "check" | "launch" | "proposal" | "schema";
  graphRef: string;
  id: string;
};

export function resultLink(view: Result["view"], graphRef: string, id: string) {
  return createDeeplink({ command: "search-graphs", context: { view, graphRef, id } });
}

export function parseResult(context: unknown): Result | undefined {
  if (!context || typeof context !== "object") return;
  const { view, graphRef, id } = context as Partial<Result>;
  if (view !== "check" && view !== "launch" && view !== "proposal" && view !== "schema") return;
  if (typeof graphRef !== "string" || !/^[^@\s]+@[^@\s]+$/.test(graphRef)) return;
  if (typeof id !== "string" || !id.trim() || /\s/.test(id)) return;
  if (view === "schema" && !/^[_A-Za-z]\w*(?:\.[_A-Za-z]\w*)?$/.test(id)) return;
  return { view, graphRef, id };
}
