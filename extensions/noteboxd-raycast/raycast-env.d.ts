/// <reference types="@raycast/api">

/* 🚧 🚧 🚧
 * This file is auto-generated from the extension's manifest.
 * Do not modify manually. Instead, update the `package.json` file.
 * 🚧 🚧 🚧 */

/* eslint-disable @typescript-eslint/ban-types */

type ExtensionPreferences = {
  /** Personal API Key (Optional) - Optional nb_live_ personal API key fallback; leave blank to sign in via Noteboxd OAuth 2.1. */
  "apiKey"?: string,
  /** Noteboxd URL - Noteboxd server origin (https://www.noteboxd.com by default). */
  "apiBaseUrl": string
}

/** Preferences accessible in all the extension's commands */
declare type Preferences = ExtensionPreferences

declare namespace Preferences {
  /** Preferences accessible in the `search-fragrances` command */
  export type SearchFragrances = ExtensionPreferences & {}
  /** Preferences accessible in the `log-wearing` command */
  export type LogWearing = ExtensionPreferences & {}
  /** Preferences accessible in the `my-cabinet` command */
  export type MyCabinet = ExtensionPreferences & {}
  /** Preferences accessible in the `quick-save` command */
  export type QuickSave = ExtensionPreferences & {}
  /** Preferences accessible in the `menu-bar-wearing` command */
  export type MenuBarWearing = ExtensionPreferences & {}
}

declare namespace Arguments {
  /** Arguments passed to the `search-fragrances` command */
  export type SearchFragrances = {}
  /** Arguments passed to the `log-wearing` command */
  export type LogWearing = {}
  /** Arguments passed to the `my-cabinet` command */
  export type MyCabinet = {}
  /** Arguments passed to the `quick-save` command */
  export type QuickSave = {}
  /** Arguments passed to the `menu-bar-wearing` command */
  export type MenuBarWearing = {}
}

