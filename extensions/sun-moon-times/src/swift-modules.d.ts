// The Raycast Swift bridge generates these bindings during `ray build`; this declaration keeps `tsc` usable without Xcode.
declare module "swift:../swift/Location" {
    export interface CurrentLocation {
        latitude: number
        longitude: number
        locality?: string
        administrativeArea?: string
        country?: string
        countryCode?: string
        timeZone: string
    }
    export function getCurrentLocation(): Promise<CurrentLocation>
}
