// Types for the Swift bridge. `ray build` generates the real bindings; this keeps `tsc` usable without Xcode.
declare module "swift:../swift/motion-cues" {
  export function toggleMotionCues(): Promise<boolean>;
  export function setMotionCues(on: boolean): Promise<boolean>;
}
