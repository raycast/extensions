import { Color, Icon } from "@raycast/api";
import type { QrType, SaveState } from "./types";

export const HISTORY_KEY = "history";

export const SCREENCAPTURE = "/usr/sbin/screencapture";
export const SCREENCAPTURE_ARGS = ["-i", "-s", "-x", "-o"];
export const NETWORKSETUP = "/usr/sbin/networksetup";
export const SCREEN_SETTINGS_URL = "x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture";

export const CONTACT_FILE = "contact.vcf";
export const EVENT_FILE = "event.ics";

export const FIELD_PATTERN = /([A-Z]+):((?:\\.|[^;])*);/gi;
export const ESCAPED_CHAR_PATTERN = /\\(.)/g;
export const FOLDED_LINE_PATTERN = /\r?\n[ \t]/g;
export const VCARD_PATTERN = /^BEGIN:VCARD/i;
export const VEVENT_PATTERN = /BEGIN:VEVENT/i;
export const VCALENDAR_PATTERN = /^BEGIN:VCALENDAR/i;
export const ICS_DATE_PATTERN = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?$/;
export const HIERARCHICAL_PATTERN = /^[a-z][a-z0-9+.-]*:\/\//i;
export const URL_SCHEME_PATTERN = /^https?:\/\//i;
export const LOOKALIKE_SCRIPT_PATTERN = /[\p{Script=Cyrillic}\p{Script=Greek}]/u;
export const IMAGE_FILE_PATTERN = /\.(png|jpe?g|heic|gif|tiff?|bmp|webp)$/i;
export const APP_EXTENSION_PATTERN = /\.app$/;
export const WIFI_DEVICE_PATTERN = /Hardware Port: Wi-Fi\nDevice: (\S+)/;

export const WARNING_ICON = { source: Icon.Warning, tintColor: Color.Orange };

export const DAY_MS = 24 * 60 * 60 * 1000;

export const TYPE_LABELS: Record<QrType, string> = {
  url: "URL",
  wifi: "Wi-Fi",
  otp: "2FA",
  contact: "Contact",
  email: "Email",
  sms: "SMS",
  phone: "Phone",
  location: "Location",
  event: "Event",
  app: "App Link",
  text: "Text",
};

export const TYPE_ICONS: Record<QrType, Icon> = {
  url: Icon.Link,
  wifi: Icon.Wifi,
  otp: Icon.Key,
  contact: Icon.Person,
  email: Icon.Envelope,
  sms: Icon.Message,
  phone: Icon.Phone,
  location: Icon.Pin,
  event: Icon.Calendar,
  app: Icon.AppWindow,
  text: Icon.Text,
};

export const SAVE_LABELS: Record<SaveState, string> = {
  saved: "Yes",
  "history-off": "No, history is off",
  "otp-off": "No, 2FA saving is off",
  failed: "No, could not save to history",
};

export const SAVE_NOTES: Record<SaveState, string> = {
  saved: "",
  "history-off": ". Not saved, history is off",
  "otp-off": ". Not saved, 2FA saving is off",
  failed: ". Could not save to history",
};

export const COPY = {
  copied: "Copied to clipboard",
  openedIn: "Opened in",
  yourBrowser: "your browser",
  calling: "Calling",
  joined: "Joined",
  mail: "Mail",
  messages: "Messages",
  maps: "Maps",
  contacts: "Contacts",
  calendar: "Calendar",
  noApp: "No app installed for this link",
  untitledEvent: "Untitled event",
  nothingFound: "No QR code found in the selected area",
  nothingInImage: "No QR code found in the image",
  noImage: "No image found. Copy an image or select one in Finder, then try again.",
  lookalike: "This domain has Cyrillic or Greek letters that can look like Latin ones",
  lookalikeCopied: "Copied, not opened. The domain has letters that can look like Latin ones",
  plainHttp: "No, plain HTTP",
  permissionNeeded: "Raycast cannot see your screen. Allow it in Screen Recording settings, then scan again.",
  scanFailed: "Could not scan",
  joinFailed: "Could not join the network",
  historyOffTitle: "History is off",
  historyOffDescription: "Scans are not being saved. Choose a history size in the extension settings to keep them.",
  otpOffTitle: "2FA codes are not saved",
  otpOffDescription: "Turn on 2FA saving in settings to keep them here.",
  emptyTitle: "No scans yet",
  emptyDescription: "Run Scan QR Code and select an area with a QR code to see it here.",
  today: "Today",
  yesterday: "Yesterday",
};
