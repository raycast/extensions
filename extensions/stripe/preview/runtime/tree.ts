/**
 * Turns the jsdom tree produced by the mocked components into a plain tree of `{ type, props, children, slots }`.
 */
import { state } from "./state";

export type TNode = {
  type: string;
  props: Record<string, unknown>;
  children: TNode[];
  slots: Record<string, TNode[]>;
};

const walkChildren = (el: Element): TNode[] => {
  const out: TNode[] = [];
  for (const child of Array.from(el.children)) {
    const tag = child.tagName.toLowerCase();
    if (tag === "rc-node") out.push(toNode(child));
    else if (tag === "rc-view")
      continue; // nested navigation levels are rendered on their own
    else if (tag !== "rc-slot") out.push(...walkChildren(child));
  }
  return out;
};

const toNode = (el: Element): TNode => {
  const id = el.getAttribute("data-id") ?? "";
  const record = state().registry.get(id);
  const node: TNode = {
    type: el.getAttribute("data-type") ?? "unknown",
    props: record?.props ?? {},
    children: [],
    slots: {},
  };
  for (const child of Array.from(el.children)) {
    const tag = child.tagName.toLowerCase();
    if (tag === "rc-slot") node.slots[child.getAttribute("data-slot") ?? ""] = walkChildren(child);
    else if (tag === "rc-node") node.children.push(toNode(child));
    else if (tag !== "rc-view") node.children.push(...walkChildren(child));
  }
  return node;
};

/** The views on the navigation stack, bottom first. Each is the list of top-level nodes of that level. */
export const readViews = (container: Element): TNode[][] => {
  const views = Array.from(container.querySelectorAll("rc-view")).sort(
    (a, b) => Number(a.getAttribute("data-depth")) - Number(b.getAttribute("data-depth")),
  );
  return views.map((v) => walkChildren(v));
};

/** A props-only signature of a tree, used to detect when rendering has settled. */
export const signature = (nodes: TNode[]): string =>
  JSON.stringify(nodes, (key, value) => {
    if (typeof value === "function") return "ƒ";
    if (value && typeof value === "object" && "$$typeof" in value) return "⟨el⟩";
    if (key === "children" && value && typeof value === "object" && !Array.isArray(value)) return "⟨el⟩";
    return value;
  });

export const find = (nodes: TNode[], pred: (n: TNode) => boolean): TNode | undefined => {
  for (const n of nodes) {
    if (pred(n)) return n;
    const inner = find([...n.children, ...Object.values(n.slots).flat()], pred);
    if (inner) return inner;
  }
  return undefined;
};
