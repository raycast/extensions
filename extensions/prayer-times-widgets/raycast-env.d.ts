/// <reference types="@raycast/api">

/* 🚧 🚧 🚧
 * This file is auto-generated from the extension's manifest.
 * Do not modify manually. Instead, update the `package.json` file.
 * 🚧 🚧 🚧 */

/* eslint-disable @typescript-eslint/ban-types */

type ExtensionPreferences = {
  /** City - Select a preset city or choose Custom Coordinates to enter latitude and longitude manually. */
  "city": "none" | "custom" | "riyadh" | "makkah" | "madinah" | "jeddah" | "dammam" | "khobar" | "taif" | "abha" | "tabuk" | "buraidah" | "dubai" | "abu-dhabi" | "doha" | "kuwait-city" | "manama" | "muscat" | "amman" | "cairo" | "alexandria" | "beirut" | "damascus" | "baghdad" | "casablanca" | "tunis" | "algiers" | "khartoum" | "sanaa" | "istanbul" | "ankara" | "london" | "paris" | "berlin" | "amsterdam" | "toronto" | "new-york" | "chicago" | "los-angeles" | "houston" | "washington-dc" | "kuala-lumpur" | "jakarta" | "singapore" | "karachi" | "lahore" | "islamabad" | "dhaka" | "delhi" | "mumbai" | "sydney" | "melbourne" | "tokyo",
  /** Custom Latitude - Decimal latitude (-90 to 90), used when City is set to Custom Coordinates. */
  "latitude"?: string,
  /** Custom Longitude - Decimal longitude (-180 to 180), used when City is set to Custom Coordinates. */
  "longitude"?: string,
  /** Location Label - Optional city label shown in the Next Prayer subtitle and commands (overrides preset city name). */
  "locationName"?: string,
  /** Calculation Method - Convention used to calculate Fajr and Isha angles or intervals. */
  "method": "UmmAlQura" | "MuslimWorldLeague" | "Egyptian" | "Karachi" | "NorthAmerica" | "Dubai" | "Qatar" | "Kuwait" | "Singapore" | "Turkey" | "Tehran" | "MoonsightingCommittee",
  /** Asr Juristic School - Shadow length rule for Asr prayer. */
  "asrSchool": "standard" | "hanafi",
  /** Time Format - Display clock times in 12-hour or 24-hour format. */
  "timeFormat": "12h" | "24h",
  /** Friday Prayer Label - Displays Jumu'ah instead of Dhuhr on Fridays. */
  "fridayJumah": boolean,
  /** Hijri Date Adjustment - Shift the Umm al-Qura Hijri date by -2 to +2 days for local moon sighting. */
  "hijriAdjustment": "-2" | "-1" | "0" | "1" | "2",
  /** Hijri Day Rollover - Choose whether the Hijri date advances at Maghrib or at midnight. */
  "hijriDayStart": "maghrib" | "midnight",
  /** Fajr Offset (Minutes) - Manual minute adjustment for Fajr (-30 to +30). */
  "offsetFajr": string,
  /** Sunrise Offset (Minutes) - Manual minute adjustment for Sunrise (-30 to +30). */
  "offsetSunrise": string,
  /** Dhuhr Offset (Minutes) - Manual minute adjustment for Dhuhr (-30 to +30). */
  "offsetDhuhr": string,
  /** Asr Offset (Minutes) - Manual minute adjustment for Asr (-30 to +30). */
  "offsetAsr": string,
  /** Maghrib Offset (Minutes) - Manual minute adjustment for Maghrib (-30 to +30). */
  "offsetMaghrib": string,
  /** Isha Offset (Minutes) - Manual minute adjustment for Isha (-30 to +30). */
  "offsetIsha": string
}

/** Preferences accessible in all the extension's commands */
declare type Preferences = ExtensionPreferences

declare namespace Preferences {
  /** Preferences accessible in the `prayer-times` command */
  export type PrayerTimes = ExtensionPreferences & {}
  /** Preferences accessible in the `qibla` command */
  export type Qibla = ExtensionPreferences & {}
}

declare namespace Preferences {
  namespace Widgets {
    export type NextPrayer = ExtensionPreferences & {}
    export type Today = ExtensionPreferences & {
  /** Prayer Order - Choose whether to place the next prayer first (best for 3-unit cards) or list chronologically from Fajr. */
  "order": "next-first" | "chronological"
}
    export type PrayerProgress = ExtensionPreferences & {}
    export type HijriDate = ExtensionPreferences & {}
    export type HijriMoon = ExtensionPreferences & {
  /** Widget Style - Show two icon rings (compact date readable at 1/3 width) or two scrollable full-date pages at 1/3 width. */
  "layout": "rings" | "pages"
}
  }
}

declare namespace Arguments {
  /** Arguments passed to the `prayer-times` command */
  export type PrayerTimes = {}
  /** Arguments passed to the `qibla` command */
  export type Qibla = {}
}

