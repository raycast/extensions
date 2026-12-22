/// <reference types="@raycast/api" />

/* 🚧 🚧 🚧
 * This file is auto-generated from the extension's manifest.
 * Do not modify manually. Instead, update the `package.json` file.
 * 🚧 🚧 🚧 */

/* eslint-disable @typescript-eslint/ban-types */

type ExtensionPreferences = {
  /** ImagineArt API Key - Create one in the ImagineArt API platform. The extension sends it as a Bearer token. */
  "apiKey": string
}

/** Preferences accessible in all the extension's commands */
declare type Preferences = ExtensionPreferences

declare namespace Preferences {
  /** Preferences accessible in the `generate-image` command */
  export type GenerateImage = ExtensionPreferences & {}
  /** Preferences accessible in the `generate-video` command */
  export type GenerateVideo = ExtensionPreferences & {}
}

declare namespace Arguments {
  /** Arguments passed to the `generate-image` command */
  export type GenerateImage = {}
  /** Arguments passed to the `generate-video` command */
  export type GenerateVideo = {}
}
