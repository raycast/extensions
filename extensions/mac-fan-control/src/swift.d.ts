// `ray build` resolves this specifier to the bindings generated from
// swift/MacFanControl; this declaration is what `tsc --noEmit` needs when it runs
// on its own. Keep it in step with the `@raycast` functions in Commands.swift.
declare module "swift:../swift/MacFanControl" {
  export function helperPath(): Promise<string>;
}
