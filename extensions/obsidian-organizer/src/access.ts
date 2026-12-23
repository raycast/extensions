import { isAbsolute, resolve } from "node:path";

// The preference must point directly at the canonical vault directory.
export function writable(selected: string, root: string) {
  return (
    isAbsolute(selected) &&
    root !== "/" &&
    resolve(selected).normalize() === root.normalize()
  );
}
