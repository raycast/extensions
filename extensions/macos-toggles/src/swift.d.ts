// Raycast generates the Swift bridge at build time.
declare module "swift:../swift/setting" {
  export function toggleSetting(command: string): Promise<boolean>;
  export function readSetting(command: string): Promise<boolean>;
}
