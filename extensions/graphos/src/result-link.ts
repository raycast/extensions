import { createDeeplink } from "@raycast/utils";

const destinations = { variant: "Explore Variant", checks: "Schema Checks", operations: "Browse Operations" };
export type Destination = keyof typeof destinations;

export function variantQuicklink(graphRef: string, view: Destination) {
  return {
    name: `${destinations[view]} · ${graphRef}`,
    link: createDeeplink({ command: "search-graphs", context: { view, graphRef } }),
  };
}

type Result = {
  view: "check" | "launch" | "proposal" | "schema";
  graphRef: string;
  id: string;
};

export function resultLink(view: Result["view"], graphRef: string, id: string) {
  return createDeeplink({ command: "search-graphs", context: { view, graphRef, id } });
}

type Shortcut = { view: Destination; graphRef: string };
export function parseResult(context: unknown): Result | Shortcut | undefined {
  if (!context || typeof context !== "object") return;
  const { view, graphRef, id } = context as { view?: unknown; graphRef?: unknown; id?: unknown };
  if (typeof graphRef !== "string" || !/^[^@\s]+@[^@\s]+$/.test(graphRef)) return;
  if (view === "variant" || view === "checks" || view === "operations") return { view, graphRef };
  if (view !== "check" && view !== "launch" && view !== "proposal" && view !== "schema") return;
  if (typeof id !== "string" || !id.trim() || /\s/.test(id)) return;
  if (view === "schema" && !/^[_A-Za-z]\w*(?:\.[_A-Za-z]\w*)?$/.test(id)) return;
  return { view, graphRef, id };
}
