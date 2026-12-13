// Raycast generates the Swift bridge during the build.
declare module "swift:../swift/setting" {
  export function toggleSetting(): Promise<boolean>;
  export function readSetting(): Promise<boolean>;
}
