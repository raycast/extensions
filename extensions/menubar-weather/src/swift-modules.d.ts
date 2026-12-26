// Keep this module declaration for Xcode-free standalone TypeScript checks while the helper package is built by Raycast.
declare module "swift:../../swift/Location" {
  export function getLocationFromAddress(address: string): Promise<unknown>;
  export function getCurrentLocation(): Promise<unknown>;
}
