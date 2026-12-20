// The Raycast Swift bridge generates these bindings during `ray build`; this declaration keeps `tsc` usable without Xcode.
declare module "swift:../../swift/Location" {
  export interface KLocation {
    latitude: number;
    longitude: number;
    thoroughfare?: string;
    subThoroughfare?: string;
    locality?: string;
    subLocality?: string;
    administrativeArea?: string;
    subAdministrativeArea?: string;
    postalCode?: string;
    country?: string;
    countryCode?: string;
  }
  export function getLocationFromAddress(address: string): Promise<KLocation>;
  export function getCurrentLocation(): Promise<KLocation>;
}
