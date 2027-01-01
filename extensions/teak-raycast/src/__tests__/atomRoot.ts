import { RegistryProvider } from "@effect/atom-react";
import { createElement, type ReactNode } from "react";

/**
 * A React root whose every render gets its own Atom registry, so one
 * test's Teak answers never reach the next.
 */
export const isolatedRoot = <
  Root extends { render: (children: ReactNode) => void },
>(
  root: Root,
): Root => {
  const render = root.render.bind(root);
  root.render = (children) =>
    render(createElement(RegistryProvider, null, children));
  return root;
};
