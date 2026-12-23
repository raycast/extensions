/// <reference types="@raycast/api">

/* 🚧 🚧 🚧
 * This file is auto-generated from the extension's manifest.
 * Do not modify manually. Instead, update the `package.json` file.
 * 🚧 🚧 🚧 */

/* eslint-disable @typescript-eslint/ban-types */

type ExtensionPreferences = {
  /** Location - Use your approximate current macOS location as your first favorite. Requires Location Services. */
  "useCurrentLocation": boolean
}

/** Preferences accessible in all the extension's commands */
declare type Preferences = ExtensionPreferences

declare namespace Preferences {
  /** Preferences accessible in the `index` command */
  export type Index = ExtensionPreferences & {}
}

declare namespace Preferences {
  namespace Widgets {
    export type FavoriteSunMoonTimes = ExtensionPreferences & {}
  }
}

declare namespace Arguments {
  /** Arguments passed to the `index` command */
  export type Index = {}
}

declare module "swift:*/Location" {
  export function getCurrentLocation(): Promise<any>;

  export class SwiftError extends Error {
    stderr: string;
    stdout: string;
  }
}

declare module "swift:*/Location" {
  export function getCurrentLocation(): Promise<any>;

  export class SwiftError extends Error {
    stderr: string;
    stdout: string;
  }
}