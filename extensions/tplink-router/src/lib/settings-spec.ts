import { Icon } from "@raycast/api";
import { isIPv4 } from "./net";

/**
 * Settings pages, mapped from the Archer web interface (Archer A6 v2, firmware 1.3.3).
 * Each section reads one form of the router; sections and pages a router doesn't have are hidden.
 * PANEL_MENU mirrors the web interface's Advanced menu, in the same order.
 */

export type FieldKind = "toggle" | "text" | "select" | "info";

export interface FieldSpec {
  key: string;
  label: string;
  kind: FieldKind;
  icon?: Icon;
  options?: { value: string; title: string }[];
  /** A router list of {name, value} to pick from, e.g. time zones. */
  optionsFrom?: string;
  placeholder?: string;
  validate?: (value: string) => string | undefined;
  /** Shown before the change is sent; for changes that can disconnect or restart things. */
  confirm?: string;
  /** How the value shows in its chip; gets the whole form too, to combine related values into one chip. */
  format?: (value: unknown, values: Record<string, unknown>) => string | undefined;
  /** A unit edited and shown together with this value, e.g. Mbps next to a bandwidth. */
  unit?: { key: string; options: { value: string; title: string }[] };
  on?: string;
  off?: string;
  /** A short explanation, shown in an info popup on the row and in the edit form. */
  hint?: string;
  /** A password: shown as dots, edited in a password field, copied concealed. */
  secret?: boolean;
  /** Hides the row unless the form's current values match, e.g. a password only for secured networks. */
  showIf?: (values: Record<string, unknown>) => boolean;
  /** Turns the router's value into editable text, e.g. minutes after midnight into 22:00. */
  decode?: (raw: unknown) => string;
  /** Turns the edited text back into the router's value; `old` is the value it replaces, if any. */
  encode?: (text: string, old?: unknown) => unknown;
  /** The router restarts after this change; the extension waits until it's back. */
  restarts?: boolean;
  /** Saves the change into another form, e.g. switching the connection type writes the chosen type's form. */
  writeForm?: (value: string) => string;
}

export interface FormSection {
  kind: "form";
  title: string;
  form: string;
  fields: FieldSpec[];
  /** Other keys of the form the router expects back unchanged when saving. */
  keep?: string[];
  /** Sends every value of the form back when saving; for forms the router only accepts whole. */
  sendAll?: boolean;
  note?: string;
}

export interface TableSection {
  kind: "table";
  title: string;
  form: string;
  operation: "load" | "read";
  rowTitle: (row: Record<string, unknown>) => string;
  rowSubtitle?: (row: Record<string, unknown>) => string | undefined;
  rowTags?: (row: Record<string, unknown>) => (string | undefined)[];
  empty?: string;
  limit?: number;
  /** Rows can be added, edited and deleted with these fields; `key` is the router's id field of a row. */
  edit?: { fields: FieldSpec[]; key: string; add?: boolean; remove?: boolean; defaults?: Record<string, unknown> };
  /** The whole list can be emptied, like the system log. */
  clear?: boolean;
  /** One-off actions on a row, e.g. unlinking a mesh extender. */
  rowActions?: RowAction[];
}

export interface RowAction {
  title: string;
  icon: Icon;
  form: string;
  params: (row: Record<string, unknown>) => Record<string, string>;
  confirm?: string;
  destructive?: boolean;
}

/** A button of a page that isn't a setting: generate a PIN, check for firmware, back up the settings. */
export interface PageAction {
  title: string;
  icon: Icon;
  hint?: string;
  /** Asked before running; for actions that restart or reset something. */
  confirm?: string;
  /** Erases or overwrites something: shown in red. */
  destructive?: boolean;
  form: string;
  params: Record<string, string>;
  /** The router restarts or drops the connection before answering. */
  ignoreResponse?: boolean;
  /** The router restarts afterwards; the extension waits until it's back. */
  restarts?: boolean;
  /** Turns the router's answer into a message. */
  result?: (data: Record<string, unknown> | undefined) => string | undefined;
  /** The router answers with a file, saved to Downloads under this name unless it names it. */
  download?: string;
  /** Asks for a file and uploads it in this form field. */
  upload?: { field: string; title: string };
  /** Asked again until `done`, e.g. while a certificate is being generated. */
  poll?: {
    form: string;
    params: Record<string, string>;
    done: (data: Record<string, unknown> | undefined) => boolean;
    /** A message when the router reports the work failed. */
    failed?: (data: Record<string, unknown> | undefined) => string | undefined;
    tries: number;
  };
  /** Sent after the action, as the web interface does (e.g. "checklast" after an upload). */
  then?: { form: string; params: Record<string, string> };
  /** A built-in screen instead of a request. */
  screen?: "admin-password" | "diagnostics";
}

export type Section = FormSection | TableSection;

export interface SettingsPageSpec {
  id: string;
  title: string;
  icon: Icon;
  description: string;
  sections: Section[];
  actions?: PageAction[];
}

const DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;
const pad = (n: number) => String(n).padStart(2, "0");

/** The router keeps Wi-Fi schedule slots as {"mon":[[7,9]]}: whole hours, end exclusive. Shown as "Mon 07:00–09:00". */
function calendarText(raw: unknown): string {
  let data: Record<string, [number, number][]> = {};
  try {
    data = typeof raw === "string" ? JSON.parse(raw || "{}") : ((raw ?? {}) as typeof data);
  } catch {
    return String(raw ?? "");
  }
  return DAYS.flatMap((day) =>
    (data[day] ?? []).map(([a, b]) => `${day[0].toUpperCase()}${day.slice(1)} ${pad(a)}:00–${pad(b)}:00`),
  ).join(", ");
}

function parseCalendar(text: string): Record<string, [number, number][]> | string {
  const result: Record<string, [number, number][]> = {};
  for (const part of text
    .split(/[,;\n]+/)
    .map((p) => p.trim())
    .filter(Boolean)) {
    const m = /^([a-z]{3})\w*\s+(\d{1,2})(?::00)?\s*[-–]\s*(\d{1,2})(?::00)?$/i.exec(part);
    const day = m?.[1].toLowerCase();
    if (!m || !day || !(DAYS as readonly string[]).includes(day))
      return `Can't read “${part}”. Use “Mon 22:00–07:00” style, whole hours.`;
    const from = Number(m[2]);
    const to = Number(m[3]);
    if (from > 24 || to > 24 || from === to) return `“${part}” needs two different hours from 0 to 24.`;
    // A slot past midnight continues on the next day, as in the web interface.
    if (from < to) (result[day] ??= []).push([from, to]);
    else {
      (result[day] ??= []).push([from, 24]);
      if (to > 0) (result[DAYS[(DAYS.indexOf(day as (typeof DAYS)[number]) + 1) % 7]] ??= []).push([0, to]);
    }
  }
  return result;
}

const minutesToTime = (raw: unknown) => {
  const n = Number(raw);
  return Number.isFinite(n) && String(raw ?? "") !== "" ? `${pad(Math.floor(n / 60) % 24)}:${pad(n % 60)}` : "";
};
const timeToMinutes = (text: string) => {
  const [h, m] = text.split(":").map(Number);
  return String(h * 60 + m);
};
const list = (raw: unknown) => (Array.isArray(raw) ? raw : []);

const titleWord = (value: unknown) => {
  const t = value === undefined || value === null ? "" : String(value);
  return t ? t[0].toUpperCase() + t.slice(1) : t;
};
const s = (value: unknown) => (value === undefined || value === null ? "" : String(value));
const mac = (value: unknown) => s(value).toUpperCase().replace(/-/g, ":");
const ipOrEmpty = (value: string) => (!value || isIPv4(value) ? undefined : "Enter an IPv4 address or leave it empty");
const ipRequired = (value: string) => (isIPv4(value) ? undefined : "Enter an IPv4 address like 192.168.0.50");
const hhmm = (value: string) => (/^([01]\d|2[0-3]):[0-5]\d$/.test(value) ? undefined : "Use 24-hour time like 03:00");
const number = (min: number, max: number) => (value: string) =>
  /^\d+$/.test(value) && Number(value) >= min && Number(value) <= max
    ? undefined
    : `Enter a number from ${min} to ${max}`;
const ssid = (value: string) =>
  !value ? "The network needs a name" : Buffer.byteLength(value) > 32 ? "Use at most 32 bytes" : undefined;
const wifiPassword = (value: string) =>
  value.length < 8 ? "Use at least 8 characters" : value.length > 63 ? "Use at most 63 characters" : undefined;
const levels = [
  { value: "off", title: "Off" },
  { value: "low", title: "Low" },
  { value: "middle", title: "Middle" },
  { value: "high", title: "High" },
];
const PROTOCOLS = [
  { value: "all", title: "All" },
  { value: "tcp", title: "TCP" },
  { value: "udp", title: "UDP" },
];
const RECONNECT = "The router reconnects to your provider to apply this, so the internet drops for a moment.";
const RESTART = "The router restarts to apply this, which takes about 2–3 minutes without internet or Wi-Fi.";
const WIFI_RESTART = "Wi-Fi restarts on this band, so its devices disconnect for a moment.";

export const HWMODES: Record<string, string> = {
  b: "802.11b Only",
  g: "802.11g Only",
  n: "802.11n Only",
  bg: "802.11b/g Mixed",
  gn: "802.11g/n Mixed",
  bgn: "802.11b/g/n Mixed",
  a: "802.11a Only",
  n_5: "802.11n Only",
  ac_5: "802.11ac Only",
  an_5: "802.11a/n Mixed",
  nac_5: "802.11n/ac Mixed",
  anac_5: "802.11a/n/ac Mixed",
};

/** Every form field of a main Wi-Fi band the web interface sends back when saving. */
const WIRELESS_KEEP = [
  "enable",
  "ssid",
  "hidden",
  "encryption",
  "psk_version",
  "psk_cipher",
  "psk_key",
  "wpa_version",
  "wpa_cipher",
  "wpa_key",
  "server",
  "port",
  "hwmode",
  "htmode",
  "channel",
  "txpower",
  "wep_mode",
  "wep_select",
  "disabled",
];

function wirelessBand(band: "2g" | "5g"): FormSection {
  const is5 = band === "5g";
  return {
    kind: "form",
    title: is5 ? "5 GHz" : "2.4 GHz",
    form: `admin/wireless?form=wireless_${band}`,
    keep: WIRELESS_KEEP,
    fields: [
      {
        key: "enable",
        label: "Wireless Radio",
        hint: "Turns this band's Wi-Fi on or off.",
        kind: "toggle",
        icon: Icon.Wifi,
        confirm: "Devices on this band, maybe including this Mac, lose Wi-Fi.",
      },
      {
        key: "ssid",
        label: "Network Name (SSID)",
        hint: "The Wi-Fi name devices see. Up to 32 characters.",
        kind: "text",
        icon: Icon.Text,
        validate: ssid,
        confirm: WIFI_RESTART,
      },
      {
        key: "hidden",
        label: "Hide SSID",
        hint: "Hides the network name; devices have to type it to join.",
        kind: "toggle",
        icon: Icon.EyeDisabled,
        confirm: WIFI_RESTART,
      },
      {
        key: "psk_key",
        label: "Password",
        hint: "8 to 63 characters. Devices have to reconnect with the new password.",
        kind: "text",
        icon: Icon.Key,
        secret: true,
        placeholder: "At least 8 characters",
        validate: wifiPassword,
        showIf: (v) => v.encryption === "psk",
        confirm: "Devices on this band have to reconnect with the new password.",
      },
      {
        key: "encryption",
        label: "Security",
        hint: "Change the security type in the web interface.",
        kind: "info",
        icon: Icon.Lock,
        format: (v) =>
          ({ none: "No Security", psk: "WPA/WPA2-Personal", wpa: "WPA/WPA2-Enterprise", wep: "WEP" })[s(v)] ?? s(v),
      },
      {
        key: "hwmode",
        label: "Mode",
        hint: "Which Wi-Fi standards this band allows. Mixed modes keep older devices working.",
        kind: "info",
        icon: Icon.Signal3,
        format: (v) => HWMODES[s(v)] ?? s(v),
      },
      {
        key: "htmode",
        label: "Channel Width",
        hint: "Wider channels are faster but more prone to interference. 20 MHz is the most reliable on 2.4 GHz.",
        kind: "select",
        icon: Icon.ArrowsExpand,
        options: [
          { value: "auto", title: "Auto" },
          { value: "20", title: "20 MHz" },
          { value: "40", title: "40 MHz" },
          ...(is5 ? [{ value: "80", title: "80 MHz" }] : []),
        ],
        confirm: WIFI_RESTART,
      },
      {
        key: "channel",
        label: "Channel",
        format: (v, values) =>
          s(v) === "auto" ? (values.current_channel ? `Auto · ${s(values.current_channel)}` : "Auto") : s(v),
        hint: "The radio channel. Auto lets the router pick the least crowded one. On 2.4 GHz, 1, 6 and 11 don't overlap.",
        kind: "select",
        icon: Icon.Hashtag,
        options: [
          { value: "auto", title: "Auto" },
          ...(is5 ? [36, 40, 44, 48] : [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]).map((c) => ({
            value: String(c),
            title: String(c),
          })),
        ],
        confirm: WIFI_RESTART,
      },
      {
        key: "txpower",
        label: "Transmit Power",
        hint: "How strong the signal is. Lower power reduces interference with neighbors in small homes.",
        kind: "select",
        icon: Icon.Signal3,
        options: [
          { value: "low", title: "Low" },
          { value: "middle", title: "Middle" },
          { value: "high", title: "High" },
        ],
        confirm: WIFI_RESTART,
      },
      { key: "macaddr", label: "MAC Address", kind: "info", icon: Icon.Fingerprint, format: mac },
    ],
  };
}

function guestBand(band: "2g" | "5g"): FormSection {
  return {
    kind: "form",
    title: band === "5g" ? "5 GHz Guest Network" : "2.4 GHz Guest Network",
    form: `admin/wireless?form=guest_${band}`,
    keep: ["enable", "ssid", "hidden", "encryption", "psk_version", "psk_cipher", "psk_key"],
    fields: [
      {
        key: "enable",
        label: "Guest Network",
        hint: "A separate Wi-Fi network for visitors, kept apart from your devices.",
        kind: "toggle",
        icon: Icon.TwoPeople,
      },
      {
        key: "ssid",
        label: "Network Name (SSID)",
        hint: "The Wi-Fi name devices see. Up to 32 characters.",
        kind: "text",
        icon: Icon.Text,
        validate: ssid,
      },
      {
        key: "hidden",
        label: "Hide SSID",
        hint: "Hides the network name; devices have to type it to join.",
        kind: "toggle",
        icon: Icon.EyeDisabled,
      },
      {
        key: "psk_key",
        label: "Password",
        hint: "8 to 63 characters. Devices have to reconnect with the new password.",
        kind: "text",
        icon: Icon.Key,
        secret: true,
        placeholder: "At least 8 characters",
        validate: wifiPassword,
        showIf: (v) => v.encryption === "psk",
      },
      {
        key: "encryption",
        label: "Security",
        hint: "Change the security type in the web interface.",
        kind: "info",
        icon: Icon.Lock,
        format: (v) => ({ none: "No Security", psk: "WPA/WPA2-Personal" })[s(v)] ?? s(v),
      },
    ],
  };
}

export const SETTINGS_PAGES: SettingsPageSpec[] = [
  // ---------- Network ----------
  {
    id: "internet",
    title: "Internet",
    icon: Icon.Globe,
    description: "How the router connects to your provider.",
    sections: [
      {
        kind: "form",
        title: "Connection Type",
        form: "admin/network?form=wan_ipv4_status",
        fields: [
          {
            key: "conntype",
            label: "Internet Connection Type",
            hint: "How your provider connects you; Dynamic IP is the most common. Fill in the type's own section below before switching to Static IP, PPPoE, L2TP or PPTP.",
            kind: "select",
            icon: Icon.Link,
            options: [
              { value: "dhcp", title: "Dynamic IP" },
              { value: "static", title: "Static IP" },
              { value: "pppoe", title: "PPPoE" },
              { value: "l2tp", title: "L2TP" },
              { value: "pptp", title: "PPTP" },
            ],
            writeForm: (v) =>
              `admin/network?form=wan_ipv4_${({ dhcp: "dynamic", static: "staticip" } as Record<string, string>)[v] ?? v}`,
            confirm: RECONNECT,
          },
        ],
      },
      {
        kind: "form",
        title: "Static IP",
        form: "admin/network?form=wan_ipv4_staticip",
        sendAll: true,
        note: "Used when the connection type is Static IP",
        fields: [
          { key: "ipaddr", label: "IP Address", kind: "text", icon: Icon.Globe, validate: ipOrEmpty },
          { key: "netmask", label: "Subnet Mask", kind: "text", icon: Icon.Network, validate: ipOrEmpty },
          { key: "gateway", label: "Default Gateway", kind: "text", icon: Icon.ArrowRight, validate: ipOrEmpty },
          { key: "pri_dns", label: "Primary DNS", kind: "text", icon: Icon.Number01, validate: ipOrEmpty },
          { key: "snd_dns", label: "Secondary DNS", kind: "text", icon: Icon.Number02, validate: ipOrEmpty },
          { key: "mtu", label: "MTU Size (bytes)", kind: "text", icon: Icon.Ruler, validate: number(576, 1500) },
        ],
      },
      ...(["pppoe", "l2tp", "pptp"] as const).map((proto): FormSection => ({
        kind: "form",
        title: proto.toUpperCase().replace("PPPOE", "PPPoE"),
        form: `admin/network?form=wan_ipv4_${proto}`,
        sendAll: true,
        note: `Used when the connection type is ${proto.toUpperCase().replace("PPPOE", "PPPoE")}`,
        fields: [
          { key: "conn_status", label: "Status", kind: "info", icon: Icon.Heartbeat, format: (v) => titleWord(v) },
          { key: "username", label: "Username", kind: "text", icon: Icon.Person },
          { key: "password", label: "Password", kind: "text", icon: Icon.Key, secret: true },
          ...(proto === "pppoe"
            ? []
            : [
                {
                  key: "server",
                  label: "VPN Server IP/Domain Name",
                  kind: "text" as const,
                  icon: Icon.Building,
                },
              ]),
          {
            key: "conn_mode",
            label: "Connection Mode",
            kind: "select",
            icon: Icon.Plug,
            options: [
              { value: "auto", title: "Always On" },
              { value: "demand", title: "Connect on Demand" },
              { value: "time", title: "Connect at a Time" },
              { value: "manual", title: "Connect Manually" },
            ],
          },
          { key: "mtu", label: "MTU Size (bytes)", kind: "text", icon: Icon.Ruler, validate: number(576, 1500) },
        ],
      })),
      {
        kind: "form",
        title: "Dynamic IP",
        form: "admin/network?form=wan_ipv4_dynamic",
        keep: ["conntype", "mac_clone_type", "mac_custom", "unicast"],
        note: "Used when the connection type is Dynamic IP",
        fields: [
          { key: "conn_status", label: "Status", kind: "info", icon: Icon.Heartbeat },
          {
            key: "ipaddr",
            label: "IP Address",
            hint: "The public address your provider gave the router.",
            kind: "info",
            icon: Icon.Globe,
          },
          { key: "netmask", label: "Subnet Mask", kind: "info", icon: Icon.Network },
          { key: "gateway", label: "Default Gateway", kind: "info", icon: Icon.ArrowRight },
          {
            key: "dns_mode",
            label: "DNS",
            hint: "Get Automatically uses your provider's DNS servers. Use These DNS Servers takes the two addresses below, e.g. 1.1.1.1 and 8.8.8.8.",
            kind: "select",
            icon: Icon.Number01,
            options: [
              { value: "dynamic", title: "Get Automatically" },
              { value: "static", title: "Use These DNS Servers" },
            ],
            confirm: RECONNECT,
          },
          {
            key: "manual_pridns",
            label: "Primary DNS",
            icon: Icon.Number01,
            showIf: (values) => values.dns_mode === "static",
            hint: "Used only when DNS is set to Use These DNS Servers.",
            kind: "text",
            placeholder: "1.1.1.1",
            validate: ipOrEmpty,
            confirm: RECONNECT,
          },
          {
            key: "manual_snddns",
            label: "Secondary DNS",
            icon: Icon.Number02,
            showIf: (values) => values.dns_mode === "static",
            hint: "A backup DNS server, used when the primary one doesn't answer.",
            kind: "text",
            placeholder: "8.8.8.8",
            validate: ipOrEmpty,
            confirm: RECONNECT,
          },
          {
            key: "hostname",
            label: "Host Name",
            hint: "The name the router shows to your provider.",
            kind: "text",
            placeholder: "Archer",
            confirm: RECONNECT,
          },
          {
            key: "mtu",
            label: "MTU Size",
            hint: "Largest packet size. Leave it at 1500 unless your provider says otherwise.",
            kind: "text",
            placeholder: "1500",
            validate: number(576, 1500),
            confirm: RECONNECT,
          },
        ],
      },
      {
        kind: "form",
        title: "MAC Clone",
        form: "admin/network?form=mac_clone_advanced",
        fields: [
          {
            key: "mac_clone_type",
            label: "MAC Address Used",
            hint: "The MAC address the router shows to your provider. Some providers lock the connection to one MAC address.",
            kind: "info",
            icon: Icon.Fingerprint,
            format: (v) => ({ default: "Default", computer: "This Computer's", custom: "Custom" })[s(v)] ?? s(v),
          },
          { key: "mac_default", label: "Default MAC Address", kind: "info", icon: Icon.Tag, format: mac },
        ],
      },
    ],
  },
  {
    id: "lan",
    title: "LAN",
    icon: Icon.House,
    description: "The router's own address on your network.",
    sections: [
      {
        kind: "form",
        title: "LAN",
        form: "admin/network?form=lan_ipv4",
        keep: ["mask_type", "custom_value", "igmp"],
        fields: [
          { key: "macaddr", label: "MAC Address", kind: "info", icon: Icon.Fingerprint, format: mac },
          {
            key: "ipaddr",
            label: "IP Address",
            hint: "The router's address on your network; you open the web interface there.",
            kind: "text",
            icon: Icon.House,
            placeholder: "192.168.0.1",
            validate: ipRequired,
            confirm:
              "Every device reconnects, and the router's address changes. Update the Router Address preference to the new address afterwards.",
          },
          { key: "mask_type", label: "Subnet Mask", kind: "info", icon: Icon.Hashtag },
          {
            key: "igmp",
            label: "IGMP Proxy",
            hint: "Lets multicast streams such as IPTV pass from the internet to your network.",
            kind: "info",
            icon: Icon.Switch,
          },
        ],
      },
    ],
  },
  {
    id: "iptv",
    title: "IPTV/VLAN",
    icon: Icon.Monitor,
    description: "VLAN and IPTV settings for providers that need them.",
    sections: [
      {
        kind: "form",
        title: "IPTV/VLAN",
        form: "admin/iptv?form=setting",
        keep: [
          "igmp_enable",
          "igmp_version",
          "internet_tag",
          "internet_vid",
          "internet_vprio",
          "iptv_tag",
          "iptv_vid",
          "iptv_vprio",
          "ipphone_tag",
          "ipphone_vid",
          "ipphone_vprio",
          "lan1",
          "lan2",
          "lan3",
          "lan4",
          "mode",
          "mcwifi_enable",
          "mciptv_enable",
        ],
        fields: [
          {
            key: "enable",
            label: "IPTV/VLAN",
            hint: "Only needed if your provider tags internet or IPTV traffic with VLAN IDs.",
            kind: "toggle",
            icon: Icon.Monitor,
            confirm: RECONNECT,
          },
          { key: "lan1", label: "LAN 1", kind: "info", icon: Icon.Plug },
          { key: "lan2", label: "LAN 2", kind: "info", icon: Icon.Plug },
          { key: "lan3", label: "LAN 3", kind: "info", icon: Icon.Plug },
          { key: "lan4", label: "LAN 4", kind: "info", icon: Icon.Plug },
          {
            key: "mcwifi_enable",
            label: "Multicast over Wi-Fi",
            hint: "Sends IPTV multicast streams over Wi-Fi too.",
            kind: "info",
            icon: Icon.Wifi,
          },
        ],
      },
    ],
  },
  {
    id: "dynamic-dns",
    title: "Dynamic DNS",
    icon: Icon.AtSymbol,
    description: "A host name that follows your changing public IP.",
    sections: [
      {
        kind: "form",
        title: "Service Provider",
        form: "admin/ddns?form=provider",
        fields: [
          {
            key: "provider",
            label: "Service Provider",
            hint: "The dynamic DNS service the router updates with your public IP.",
            kind: "info",
            icon: Icon.Globe,
          },
        ],
      },
      {
        kind: "form",
        title: "DynDNS",
        form: "admin/ddns?form=dyndns",
        fields: [
          { key: "domain", label: "Domain Name", kind: "info", icon: Icon.Link },
          { key: "status", label: "Status", kind: "info", icon: Icon.Info },
          { key: "update_time", label: "Last Update", kind: "info", icon: Icon.Clock },
        ],
      },
      {
        kind: "form",
        title: "No-IP",
        form: "admin/ddns?form=noip",
        fields: [
          { key: "domain", label: "Domain Name", kind: "info", icon: Icon.Link },
          { key: "status", label: "Status", kind: "info", icon: Icon.Info },
          { key: "update_time", label: "Last Update", kind: "info", icon: Icon.Clock },
        ],
      },
    ],
  },
  {
    id: "advanced-routing",
    title: "Advanced Routing",
    icon: Icon.Shuffle,
    description: "Static routes and the routing table.",
    sections: [
      {
        kind: "table",
        title: "Static Routing",
        form: "admin/network?form=routes_static",
        operation: "load",
        rowTitle: (r) => `${s(r.target ?? r.dest)} / ${s(r.netmask ?? r.mask)}`,
        rowSubtitle: (r) => `via ${s(r.gateway)}`,
        rowTags: (r) => [s(r.interface).toUpperCase(), r.enable === "off" ? "Off" : undefined],
        empty: "No static routes",
        edit: {
          key: "name",
          add: true,
          remove: true,
          defaults: { enable: "on", interface: "lan" },
          fields: [
            { key: "name", label: "Description", kind: "text", icon: Icon.Text },
            { key: "target", label: "Network Destination", kind: "text", icon: Icon.Pin, validate: ipRequired },
            { key: "netmask", label: "Subnet Mask", kind: "text", icon: Icon.Network, validate: ipRequired },
            { key: "gateway", label: "Default Gateway", kind: "text", icon: Icon.ArrowRight, validate: ipRequired },
            {
              key: "interface",
              label: "Interface",
              kind: "select",
              icon: Icon.Plug,
              options: [
                { value: "lan", title: "LAN" },
                { value: "wan", title: "WAN" },
              ],
            },
            { key: "enable", label: "Enabled", kind: "toggle", icon: Icon.Switch },
          ],
        },
      },
      {
        kind: "table",
        title: "System Routing Table",
        form: "admin/network?form=routes_system",
        operation: "load",
        rowTitle: (r) => `${s(r.dest)} / ${s(r.mask)}`,
        rowSubtitle: (r) => `via ${s(r.gateway)}`,
        rowTags: (r) => [s(r.interface).toUpperCase()],
      },
    ],
  },

  // ---------- Operation Mode ----------
  {
    id: "operation-mode",
    title: "Operation Mode",
    icon: Icon.Switch,
    description: "Router or access point mode.",
    sections: [
      {
        kind: "form",
        title: "Switch Mode",
        form: "admin/system?form=sysmode",
        fields: [
          {
            key: "mode",
            label: "Current Mode",
            kind: "select",
            icon: Icon.Switch,
            options: [
              { value: "router", title: "Wireless Router" },
              { value: "ap", title: "Access Point" },
            ],
            restarts: true,
            confirm:
              "The router restarts in the new mode. In Access Point mode it gets its address from your main router, so update the Router Address preference afterwards.",
          },
        ],
      },
    ],
  },

  // ---------- Wireless ----------
  {
    id: "wireless-settings",
    title: "Wireless Settings",
    icon: Icon.Wifi,
    description: "Radios, network names, channels, width and transmit power.",
    sections: [
      {
        kind: "form",
        title: "Smart Connect",
        form: "admin/wireless?form=smart_connect",
        fields: [
          {
            key: "smart_enable",
            label: "Smart Connect",
            hint: "Gives both bands one network name and moves devices to the best band automatically.",
            kind: "toggle",
            icon: Icon.Wifi,
            confirm: "Both bands restart and share one network name, so wireless devices disconnect for a moment.",
          },
        ],
      },
      wirelessBand("2g"),
      wirelessBand("5g"),
    ],
  },
  {
    id: "wps",
    title: "WPS",
    icon: Icon.Key,
    description: "Push-button and PIN connection for devices.",
    sections: [
      {
        kind: "form",
        title: "WPS",
        form: "admin/wireless?form=syspara_wps",
        fields: [
          {
            key: "wps",
            label: "WPS",
            hint: "Lets devices join by pressing the WPS button or entering a PIN. Turning it off is more secure.",
            kind: "toggle",
            icon: Icon.Key,
          },
        ],
      },
    ],
    actions: [
      {
        title: "Connect a Device (Push Button)",
        icon: Icon.Plug,
        hint: "Starts WPS for 2 minutes; press the WPS button on the device to join.",
        form: "admin/wireless?form=wps_connect",
        params: { option: "pbc" },
        result: () => "WPS is on for 2 minutes — press the device's WPS button",
      },
      {
        title: "Generate New Router PIN",
        icon: Icon.Key,
        form: "admin/wireless?form=wps_pin",
        params: { operation: "write", option: "generate" },
        result: (d) => (d?.wps_pin ? `New router PIN: ${s(d.wps_pin)}` : undefined),
      },
      {
        title: "Restore Default Router PIN",
        icon: Icon.ArrowCounterClockwise,
        form: "admin/wireless?form=wps_pin",
        params: { operation: "write", option: "default" },
        result: (d) => (d?.wps_pin ? `Router PIN: ${s(d.wps_pin)}` : undefined),
      },
    ],
  },
  {
    id: "wireless-schedule",
    title: "Wireless Schedule",
    icon: Icon.Calendar,
    description: "Turns Wi-Fi off on a schedule, per band.",
    sections: [
      {
        kind: "form",
        title: "2.4 GHz",
        form: "admin/wireless?form=wireless_schedule_2g",
        fields: [
          {
            key: "enable",
            label: "Wireless Schedule",
            hint: "Turns Wi-Fi off during the time slots below.",
            kind: "toggle",
            icon: Icon.Calendar,
          },
          {
            key: "calendar",
            label: "Time Slots",
            hint: "When Wi-Fi is off, in whole hours, e.g. “Mon 22:00–07:00, Sat 01:00–09:00”. A slot past midnight continues on the next day.",
            kind: "text",
            icon: Icon.Clock,
            placeholder: "Mon 22:00–07:00, Tue 22:00–07:00",
            decode: calendarText,
            format: (v) => calendarText(v) || "None",
            validate: (v) => {
              const parsed = parseCalendar(v);
              return typeof parsed === "string" ? parsed : undefined;
            },
            encode: (v) => JSON.stringify(parseCalendar(v)),
          },
        ],
      },
      {
        kind: "form",
        title: "5 GHz",
        form: "admin/wireless?form=wireless_schedule_5g",
        fields: [
          {
            key: "enable",
            label: "Wireless Schedule",
            hint: "Turns Wi-Fi off during the time slots below.",
            kind: "toggle",
            icon: Icon.Calendar,
          },
          {
            key: "calendar",
            label: "Time Slots",
            hint: "When Wi-Fi is off, in whole hours, e.g. “Mon 22:00–07:00, Sat 01:00–09:00”. A slot past midnight continues on the next day.",
            kind: "text",
            icon: Icon.Clock,
            placeholder: "Mon 22:00–07:00, Tue 22:00–07:00",
            decode: calendarText,
            format: (v) => calendarText(v) || "None",
            validate: (v) => {
              const parsed = parseCalendar(v);
              return typeof parsed === "string" ? parsed : undefined;
            },
            encode: (v) => JSON.stringify(parseCalendar(v)),
          },
        ],
      },
      {
        kind: "form",
        title: "Right Now",
        form: "admin/wireless?form=wireless_schedule_wifi_disable",
        fields: [
          {
            key: "disable_2g",
            label: "2.4 GHz Off by Schedule",
            kind: "info",
            icon: Icon.Moon,
            format: (v) => (v === true || v === "true" ? "Yes" : "No"),
          },
          {
            key: "disable_5g",
            label: "5 GHz Off by Schedule",
            kind: "info",
            icon: Icon.Moon,
            format: (v) => (v === true || v === "true" ? "Yes" : "No"),
          },
        ],
      },
    ],
  },
  {
    id: "txbf",
    title: "TxBF, MU-MIMO",
    icon: Icon.Livestream,
    description: "Beamforming, MU-MIMO and Airtime Fairness.",
    sections: [
      {
        kind: "form",
        title: "5 GHz",
        form: "admin/wireless?form=wireless_5g",
        keep: WIRELESS_KEEP,
        fields: [
          {
            key: "txbf_enable",
            label: "Beamforming (TxBF)",
            hint: "Aims the 5 GHz signal at devices for better range and speed.",
            kind: "toggle",
            icon: Icon.Signal3,
            confirm: WIFI_RESTART,
          },
          {
            key: "mumimo",
            label: "MU-MIMO",
            hint: "Lets the router talk to several 5 GHz devices at the same time.",
            kind: "toggle",
            icon: Icon.Devices,
            confirm: WIFI_RESTART,
          },
          {
            key: "atf",
            label: "Airtime Fairness",
            hint: "Gives every device equal airtime, so slow devices don't slow down fast ones.",
            kind: "toggle",
            icon: Icon.Clock,
            confirm: WIFI_RESTART,
          },
        ],
      },
      {
        kind: "form",
        title: "2.4 GHz",
        form: "admin/wireless?form=wireless_2g",
        keep: WIRELESS_KEEP,
        fields: [
          {
            key: "atf",
            label: "Airtime Fairness",
            hint: "Gives every device equal airtime, so slow devices don't slow down fast ones.",
            kind: "toggle",
            icon: Icon.Clock,
            confirm: WIFI_RESTART,
          },
        ],
      },
    ],
  },
  {
    id: "wireless-statistics",
    title: "Statistics",
    icon: Icon.BarChart,
    description: "Packets sent and received by each wireless device.",
    sections: [
      {
        kind: "table",
        title: "Wireless Devices",
        form: "admin/wireless?form=statistics",
        operation: "load",
        rowTitle: (r) => mac(r.mac),
        rowSubtitle: (r) => s(r.type),
        rowTags: (r) => [
          `↑ ${Number(r.txpkts ?? 0).toLocaleString("en-US")}`,
          `↓ ${Number(r.rxpkts ?? 0).toLocaleString("en-US")}`,
          s(r.encryption).toUpperCase() || undefined,
        ],
        empty: "No wireless devices",
      },
    ],
  },
  {
    id: "onemesh",
    title: "OneMesh",
    icon: Icon.Layers,
    description: "TP-Link extenders joined to this router.",
    sections: [
      {
        kind: "form",
        title: "Mesh",
        form: "admin/onemesh_network?form=mesh_topology",
        fields: [
          { key: "name", label: "Router", kind: "info", icon: Icon.House },
          { key: "mesh_sclient_num", label: "Extenders", kind: "info", icon: Icon.Network },
          { key: "mesh_nclient_num", label: "Devices", kind: "info", icon: Icon.Devices },
        ],
      },
      {
        kind: "table",
        title: "Extenders",
        form: "admin/onemesh_network?form=mesh_sclient_list_all",
        operation: "read",
        rowTitle: (r) => s(r.name) || mac(r.mac),
        rowSubtitle: (r) => s(r.ip),
        rowTags: (r) => [s(r.model), s(r.status)],
        empty: "No OneMesh extenders",
        rowActions: [
          {
            title: "Remove from OneMesh",
            icon: Icon.MinusCircle,
            destructive: true,
            form: "admin/onemesh_network?form=available_mesh_device_manage",
            params: (r) => ({ operation: "unlink", mac: s(r.mac) }),
            confirm: "The extender leaves the OneMesh network and works on its own again.",
          },
        ],
      },
      {
        kind: "table",
        title: "Available Devices",
        form: "admin/onemesh_network?form=available_mesh_device_list",
        operation: "read",
        rowTitle: (r) => s(r.name) || mac(r.mac),
        rowSubtitle: (r) => s(r.ip),
        rowTags: (r) => [s(r.model)],
        empty: "No OneMesh devices nearby",
        rowActions: [
          {
            title: "Add to OneMesh",
            icon: Icon.PlusCircle,
            form: "admin/onemesh_network?form=available_mesh_device_manage",
            params: (r) => ({ operation: "link", mac: s(r.mac) }),
          },
        ],
      },
    ],
  },

  // ---------- Guest Network ----------
  {
    id: "guest-network",
    title: "Guest Network",
    icon: Icon.TwoPeople,
    description: "Separate Wi-Fi for guests and what they can reach.",
    sections: [
      {
        kind: "form",
        title: "Settings",
        form: "admin/wireless?form=guest",
        fields: [
          {
            key: "isolate",
            label: "Allow Guests to See Each Other",
            hint: "Lets devices on the guest network reach each other.",
            kind: "toggle",
            icon: Icon.TwoPeople,
          },
          {
            key: "access",
            label: "Allow Guests to Access My Local Network",
            hint: "Lets guests reach your computers, printers and other devices on the main network.",
            kind: "toggle",
            icon: Icon.House,
            confirm: "Guests can then reach your computers, NAS and other devices on the main network.",
          },
        ],
      },
      guestBand("2g"),
      guestBand("5g"),
    ],
  },

  // ---------- Parental Controls ----------
  {
    id: "parental-controls",
    title: "Parental Controls",
    icon: Icon.PersonCircle,
    description: "Profiles with devices, blocked websites, daily time limits and bedtime.",
    sections: [
      {
        kind: "table",
        title: "Profiles",
        form: "admin/smart_network?form=patrol_owner_list",
        operation: "load",
        rowTitle: (r) => s(r.name ?? r.owner_name ?? r.owner_id),
        rowSubtitle: (r) =>
          list(r.client_list)
            .map((d) => s((d as Record<string, unknown>).name) || mac((d as Record<string, unknown>).mac))
            .join(", "),
        rowTags: (r) => [
          r.internet_blocked === true ? "Paused" : undefined,
          r.enable_workday_time_limit === true || r.enable_weekend_time_limit === true ? "Time Limit" : undefined,
          r.enable_workday_bed_time === true || r.enable_weekend_bed_time === true ? "Bedtime" : undefined,
          list(r.website_list).length ? `${list(r.website_list).length} Blocked Sites` : undefined,
        ],
        empty: "No profiles",
        edit: {
          key: "owner_id",
          add: true,
          remove: true,
          defaults: {
            client_list: [],
            website_list: [],
            internet_blocked: false,
            enable_workday_time_limit: false,
            workday_daily_time: "120",
            enable_weekend_time_limit: false,
            weekend_daily_time: "120",
            enable_workday_bed_time: false,
            workday_bed_time_begin: "1320",
            workday_bed_time_end: "420",
            enable_weekend_bed_time: false,
            weekend_bed_time_begin: "1320",
            weekend_bed_time_end: "420",
          },
          fields: [
            { key: "name", label: "Profile Name", kind: "text", icon: Icon.Person },
            {
              key: "client_list",
              label: "Devices",
              hint: "MAC addresses separated by commas. Copy them from Status › Connected Devices (⌘⇧M).",
              kind: "text",
              icon: Icon.Devices,
              decode: (v) =>
                list(v)
                  .map((d) => mac((d as Record<string, unknown>).mac))
                  .join(", "),
              encode: (v, old) =>
                v
                  .split(/[,\s]+/)
                  .filter(Boolean)
                  .map((m) => {
                    const dashed = m.toUpperCase().replace(/[:.]/g, "-");
                    // Devices that stay in the profile keep their name and type.
                    const kept = list(old).find((d) => mac((d as Record<string, unknown>).mac) === mac(dashed));
                    return kept ?? { mac: dashed, name: "", device_id: dashed.replace(/-/g, ""), client_type: "other" };
                  }),
              format: (v) => `${list(v).length}`,
            },
            {
              key: "website_list",
              label: "Blocked Websites",
              hint: "Addresses or keywords separated by commas.",
              kind: "text",
              icon: Icon.XMarkCircle,
              decode: (v) => list(v).map(String).join(", "),
              encode: (v) =>
                v
                  .split(/[,\n]+/)
                  .map((x) => x.trim())
                  .filter(Boolean),
            },
            { key: "internet_blocked", label: "Internet Paused", kind: "toggle", icon: Icon.Pause },
            { key: "enable_workday_time_limit", label: "School Nights Time Limit", kind: "toggle", icon: Icon.Clock },
            {
              key: "workday_daily_time",
              label: "School Nights Minutes a Day",
              kind: "text",
              icon: Icon.Hourglass,
              validate: number(1, 1440),
            },
            { key: "enable_weekend_time_limit", label: "Weekend Time Limit", kind: "toggle", icon: Icon.Clock },
            {
              key: "weekend_daily_time",
              label: "Weekend Minutes a Day",
              kind: "text",
              icon: Icon.Hourglass,
              validate: number(1, 1440),
            },
            ...(["workday", "weekend"] as const).flatMap((when): FieldSpec[] => {
              const name = when === "workday" ? "School Nights" : "Weekend";
              return [
                { key: `enable_${when}_bed_time`, label: `${name} Bedtime`, kind: "toggle", icon: Icon.Moon },
                {
                  key: `${when}_bed_time_begin`,
                  label: `${name} Bedtime From`,
                  kind: "text",
                  icon: Icon.Moon,
                  validate: hhmm,
                  decode: minutesToTime,
                  encode: timeToMinutes,
                },
                {
                  key: `${when}_bed_time_end`,
                  label: `${name} Bedtime To`,
                  kind: "text",
                  icon: Icon.Sun,
                  validate: hhmm,
                  decode: minutesToTime,
                  encode: timeToMinutes,
                },
              ];
            }),
          ],
        },
      },
    ],
  },

  // ---------- QoS ----------
  {
    id: "qos",
    title: "QoS",
    icon: Icon.Gauge,
    description: "Bandwidth limits and device priority.",
    sections: [
      {
        kind: "form",
        title: "Global Settings",
        form: "admin/smart_network?form=qos",
        keep: ["high", "middle", "low", "time", "enable_app", "enable_phy"],
        fields: [
          {
            key: "enable",
            label: "QoS",
            hint: "Gives devices you mark as priority more bandwidth when the connection is busy.",
            kind: "toggle",
            icon: Icon.Gauge,
          },
          {
            key: "up_band",
            unit: {
              key: "up_unit",
              options: [
                { value: "mbps", title: "Mbps" },
                { value: "kbps", title: "Kbps" },
              ],
            },
            format: (v, values) => `${s(v)} ${s(values.up_unit) === "kbps" ? "Kbps" : "Mbps"}`,
            label: "Upload Bandwidth",
            hint: "Your real upload speed from your plan. QoS only works well if this is close to the truth.",
            kind: "text",
            icon: Icon.ArrowUp,
            placeholder: "1000",
            validate: number(1, 1000000),
          },
          {
            key: "down_band",
            unit: {
              key: "down_unit",
              options: [
                { value: "mbps", title: "Mbps" },
                { value: "kbps", title: "Kbps" },
              ],
            },
            format: (v, values) => `${s(v)} ${s(values.down_unit) === "kbps" ? "Kbps" : "Mbps"}`,
            label: "Download Bandwidth",
            hint: "Your real download speed from your plan.",
            kind: "text",
            icon: Icon.ArrowDown,
            placeholder: "1000",
            validate: number(1, 1000000),
          },
        ],
      },
      {
        kind: "table",
        title: "Device Priority",
        form: "admin/smart_network?form=device_priority",
        operation: "load",
        rowTitle: (r) => (s(r.deviceName) && s(r.deviceName) !== "*" ? s(r.deviceName) : mac(r.mac)),
        rowSubtitle: (r) => (s(r.deviceTag) === "offline" ? "Offline" : s(r.deviceTag)),
        rowTags: (r) => [r.enablePriority === true || r.enablePriority === "on" ? "Priority" : undefined],
        limit: 60,
        edit: {
          key: "mac",
          fields: [
            { key: "enablePriority", label: "Priority", kind: "toggle", icon: Icon.Star },
            {
              key: "timePeriod",
              label: "Timing",
              kind: "select",
              icon: Icon.Clock,
              options: [
                { value: "-1", title: "Always" },
                { value: "1", title: "1 Hour" },
                { value: "2", title: "2 Hours" },
                { value: "4", title: "4 Hours" },
              ],
            },
          ],
        },
      },
    ],
  },

  // ---------- Security ----------
  {
    id: "security-settings",
    title: "Settings",
    icon: Icon.Shield,
    description: "SPI firewall and protection against flooding attacks.",
    sections: [
      {
        kind: "form",
        title: "Firewall",
        form: "admin/security_settings?form=spi_enable",
        fields: [
          {
            key: "enable",
            label: "SPI Firewall",
            hint: "Stateful Packet Inspection: only lets in traffic that belongs to connections your devices started.",
            kind: "toggle",
            icon: Icon.Shield,
            confirm: "Turning the firewall off exposes your network to more attacks from the internet.",
          },
        ],
      },
      {
        kind: "form",
        title: "DoS Protection",
        form: "admin/security_settings?form=enable",
        fields: [
          {
            key: "enable",
            label: "DoS Protection",
            hint: "Protects against flooding attacks from the internet.",
            kind: "toggle",
            icon: Icon.Bug,
          },
        ],
      },
      {
        kind: "form",
        title: "DoS Protection Levels",
        form: "admin/security_settings?form=dos",
        fields: [
          {
            key: "icmp_level",
            label: "ICMP-FLOOD Attack Filtering",
            hint: "How aggressively ping floods are blocked. Higher levels block sooner.",
            kind: "select",
            icon: Icon.Bolt,
            options: levels,
          },
          {
            key: "udp_level",
            label: "UDP-FLOOD Attack Filtering",
            hint: "How aggressively UDP floods are blocked.",
            kind: "select",
            icon: Icon.Waveform,
            options: levels,
          },
          {
            key: "syn_level",
            label: "TCP-SYN-FLOOD Attack Filtering",
            hint: "How aggressively TCP SYN floods are blocked.",
            kind: "select",
            icon: Icon.Repeat,
            options: levels,
          },
        ],
      },
    ],
  },
  {
    id: "ip-mac-binding",
    title: "IP & MAC Binding",
    icon: Icon.Link,
    description: "Ties IP addresses to MAC addresses against ARP spoofing.",
    sections: [
      {
        kind: "form",
        title: "Settings",
        form: "admin/imb?form=setting",
        fields: [
          {
            key: "enable",
            label: "ARP Binding",
            hint: "Only lets the devices in the binding list use their IP addresses, against ARP spoofing.",
            kind: "toggle",
            icon: Icon.Link,
          },
        ],
      },
      {
        kind: "table",
        title: "Binding List",
        form: "admin/imb?form=bind_list",
        operation: "load",
        rowTitle: (r) => s(r.description) || mac(r.mac),
        rowSubtitle: (r) => s(r.ipaddr),
        rowTags: (r) => [r.enable === "on" ? "On" : "Off"],
        empty: "No bindings",
        edit: {
          key: "mac",
          add: true,
          remove: true,
          defaults: { enable: "on" },
          fields: [
            { key: "mac", label: "MAC Address", kind: "text", icon: Icon.Fingerprint },
            { key: "ipaddr", label: "IP Address", kind: "text", icon: Icon.Network, validate: ipRequired },
            { key: "description", label: "Description", kind: "text", icon: Icon.Text },
            { key: "enable", label: "Enabled", kind: "toggle", icon: Icon.Switch },
          ],
        },
      },
      {
        kind: "table",
        title: "ARP List",
        form: "admin/imb?form=arp_list",
        operation: "load",
        rowTitle: (r) => s(r.ipaddr),
        rowSubtitle: (r) => mac(r.mac),
        rowTags: (r) => [r.enable === "on" ? "Bound" : "Unbound"],
        rowActions: [
          {
            title: "Bind IP and MAC",
            icon: Icon.Link,
            form: "admin/imb?form=bind_list",
            params: (r) => ({
              operation: "insert",
              key: "add",
              old: "add",
              new: JSON.stringify({ mac: s(r.mac), ipaddr: s(r.ipaddr), description: "", enable: "on" }),
            }),
          },
        ],
      },
    ],
  },

  // ---------- NAT Forwarding ----------
  {
    id: "alg",
    title: "ALG",
    icon: Icon.Code,
    description: "NAT, hardware NAT and protocol helpers (ALG).",
    sections: [
      {
        kind: "form",
        title: "NAT",
        form: "admin/nat?form=setting",
        fields: [
          {
            key: "enable",
            label: "NAT",
            hint: "Shares one public IP between your devices. Turning it off breaks normal internet use.",
            kind: "toggle",
            icon: Icon.ArrowRight,
            confirm: RESTART,
            restarts: true,
          },
          {
            key: "boost_enable",
            label: "NAT Boost (Hardware NAT)",
            hint: "Speeds up routing in hardware. Some features, like QoS, may need it off.",
            kind: "toggle",
            icon: Icon.Bolt,
            confirm: RESTART,
            restarts: true,
          },
        ],
      },
      {
        kind: "form",
        title: "ALG",
        form: "admin/nat?form=alg",
        fields: [
          {
            key: "ftp",
            label: "FTP ALG",
            hint: "Helps FTP connections through NAT.",
            kind: "toggle",
            icon: Icon.Folder,
          },
          { key: "tftp", label: "TFTP ALG", kind: "toggle", icon: Icon.Document },
          { key: "h323", label: "H323 ALG", kind: "toggle", icon: Icon.Video },
          { key: "rtsp", label: "RTSP ALG", kind: "toggle", icon: Icon.Livestream },
          {
            key: "sip",
            label: "SIP ALG",
            hint: "Rewrites VoIP (SIP) traffic for NAT. Turn it off if calls have one-way audio.",
            kind: "toggle",
            icon: Icon.Mobile,
          },
          {
            key: "pptp",
            label: "PPTP Passthrough",
            hint: "Lets PPTP VPN clients on your network connect out.",
            kind: "toggle",
            icon: Icon.Lock,
          },
          {
            key: "l2tp",
            label: "L2TP Passthrough",
            hint: "Lets L2TP VPN clients on your network connect out.",
            kind: "toggle",
            icon: Icon.LockUnlocked,
          },
          {
            key: "ipsec",
            label: "IPsec Passthrough",
            hint: "Lets IPsec VPN clients on your network connect out.",
            kind: "toggle",
            icon: Icon.Shield,
          },
        ],
      },
    ],
  },
  {
    id: "port-triggering",
    title: "Port Triggering",
    icon: Icon.Bolt,
    description: "Opens ports when a device starts an outgoing connection.",
    sections: [
      {
        kind: "table",
        title: "Port Triggering",
        form: "admin/nat?form=pt",
        operation: "load",
        rowTitle: (r) => s(r.name ?? r.application),
        rowSubtitle: (r) => `${s(r.trigger_port)} → ${s(r.external_port)}`,
        rowTags: (r) => [r.enable === "off" ? "Off" : undefined],
        empty: "No port triggering rules",
        edit: {
          key: "name",
          add: true,
          remove: true,
          defaults: { enable: "on" },
          fields: [
            { key: "name", label: "Application", kind: "text", icon: Icon.AppWindow },
            { key: "trigger_port", label: "Triggering Port", kind: "text", icon: Icon.Hashtag },
            {
              key: "trigger_protocol",
              label: "Triggering Protocol",
              kind: "select",
              icon: Icon.Network,
              options: PROTOCOLS,
            },
            { key: "external_port", label: "External Port", kind: "text", icon: Icon.ArrowRightCircle },
            {
              key: "external_protocol",
              label: "External Protocol",
              kind: "select",
              icon: Icon.Layers,
              options: PROTOCOLS,
            },
            { key: "enable", label: "Enabled", kind: "toggle", icon: Icon.Switch },
          ],
        },
      },
    ],
  },
  {
    id: "dmz",
    title: "DMZ",
    icon: Icon.Exclamationmark,
    description: "Sends all unrequested internet traffic to one device.",
    sections: [
      {
        kind: "form",
        title: "DMZ",
        form: "admin/nat?form=dmz",
        fields: [
          {
            key: "enable",
            label: "DMZ",
            hint: "Forwards every unrequested internet connection to one device. Use port forwarding instead when you can.",
            kind: "toggle",
            icon: Icon.Exclamationmark,
            confirm: "The DMZ host is fully exposed to the internet on every port.",
          },
          {
            key: "ipaddr",
            label: "DMZ Host IP Address",
            hint: "The device that gets all unrequested traffic. Reserve its address in DHCP Server.",
            kind: "text",
            icon: Icon.Monitor,
            placeholder: "192.168.0.50",
            validate: ipRequired,
          },
        ],
      },
    ],
  },
  {
    id: "upnp",
    title: "UPnP",
    icon: Icon.Plug,
    description: "Lets apps and consoles open ports by themselves.",
    sections: [
      {
        kind: "form",
        title: "UPnP",
        form: "admin/upnp?form=enable",
        fields: [
          {
            key: "enable",
            label: "UPnP",
            hint: "Lets apps and consoles open ports by themselves. Convenient, but any app on your network can use it.",
            kind: "toggle",
            icon: Icon.Plug,
          },
        ],
      },
      {
        kind: "table",
        title: "UPnP Service List",
        form: "admin/upnp?form=service",
        operation: "load",
        rowTitle: (r) => s(r.description ?? r.service ?? r.name) || `Port ${s(r.external_port)}`,
        rowSubtitle: (r) => `${s(r.external_port)} → ${s(r.ipaddr)}:${s(r.internal_port)}`,
        rowTags: (r) => [s(r.protocol).toUpperCase()],
        empty: "No ports opened by apps",
      },
    ],
  },

  // ---------- IPv6 ----------
  {
    id: "ipv6",
    title: "IPv6",
    icon: Icon.Compass,
    description: "IPv6 internet connection.",
    sections: [
      {
        kind: "form",
        title: "Internet",
        form: "admin/network?form=wan_ipv6_status",
        keep: ["conntype"],
        fields: [
          {
            key: "enable",
            label: "IPv6",
            hint: "Turns IPv6 on. Your provider has to support it.",
            kind: "toggle",
            icon: Icon.Globe,
            confirm: RECONNECT,
          },
          {
            key: "conntype",
            label: "Internet Connection Type",
            hint: "How your provider gives you IPv6; Pass-Through passes it from your provider's router.",
            kind: "select",
            options: [
              { value: "dhcp6c", title: "Dynamic IP (SLAAC/DHCPv6)" },
              { value: "staticv6", title: "Static IP" },
              { value: "pppoev6", title: "PPPoE" },
              { value: "6to4", title: "6to4 Tunnel" },
              { value: "passthrough", title: "Pass-Through (Bridge)" },
            ],
            writeForm: (v) =>
              `admin/network?form=${({ dhcp6c: "wan_ipv6_dynamic", staticv6: "wan_ipv6_static", pppoev6: "wan_ipv6_pppoe", "6to4": "wan_ipv6_tunnel", passthrough: "wan_ipv6_pass" } as Record<string, string>)[v] ?? "wan_ipv6_dynamic"}`,
            confirm: RECONNECT,
          },
        ],
      },
      {
        kind: "form",
        title: "LAN",
        form: "admin/network?form=lan_ipv6",
        fields: [
          { key: "assign_type", label: "Assigned Type", kind: "info", icon: Icon.Network },
          { key: "address", label: "LAN IPv6 Address", kind: "info", icon: Icon.House },
        ],
      },
    ],
  },

  // ---------- VPN Server ----------
  {
    id: "openvpn",
    title: "OpenVPN",
    icon: Icon.Lock,
    description: "Connect to your home network from outside with OpenVPN.",
    sections: [
      {
        kind: "form",
        title: "OpenVPN",
        form: "admin/openvpn?form=config",
        keep: ["proto", "port", "access", "serverip", "mask"],
        fields: [
          {
            key: "enabled",
            label: "VPN Server",
            hint: "Lets you connect to your home network from outside.",
            kind: "toggle",
            icon: Icon.Lock,
          },
          {
            key: "proto",
            label: "Service Type",
            kind: "select",
            icon: Icon.Layers,
            options: [
              { value: "udp", title: "UDP" },
              { value: "tcp", title: "TCP" },
            ],
          },
          { key: "port", label: "Service Port", kind: "text", icon: Icon.Hashtag, validate: number(1024, 65535) },
          { key: "serverip", label: "VPN Subnet", kind: "text", icon: Icon.Network, validate: ipRequired },
          { key: "mask", label: "VPN Netmask", kind: "text", icon: Icon.Hashtag, validate: ipRequired },
          {
            key: "access",
            label: "Client Access",
            hint: "What VPN clients can reach: only your home network, or the internet through your home too.",
            kind: "info",
            icon: Icon.House,
            format: (v) => ({ home: "Home Network Only", all: "Internet and Home Network" })[s(v)] ?? s(v),
          },
          {
            key: "cert_exist",
            label: "Certificate",
            kind: "info",
            icon: Icon.Document,
            format: (v) => (v === true || v === "true" ? "Generated" : "Not Generated"),
          },
        ],
      },
    ],
    actions: [
      {
        title: "Generate Certificate",
        destructive: true,
        icon: Icon.Key,
        hint: "Makes a new certificate; clients need the new config file afterwards.",
        confirm: "Clients using the current config file stop connecting until they get the new one.",
        form: "admin/openvpn?form=openvpn_cert",
        params: { operation: "generate" },
        poll: {
          form: "admin/openvpn?form=openvpn_cert",
          params: { operation: "check" },
          done: (d) => s(d?.cert_status) !== "generating",
          failed: (d) => (s(d?.cert_status) === "error" ? "The router couldn't generate the certificate." : undefined),
          tries: 30,
        },
        result: () => "Certificate generated — export the config file again",
      },
      {
        title: "Export Configuration File",
        icon: Icon.Download,
        form: "admin/openvpn?form=export",
        params: { operation: "backup" },
        download: "OpenVPN-Config.ovpn",
      },
    ],
  },
  {
    id: "pptp-vpn",
    title: "PPTP VPN",
    icon: Icon.LockUnlocked,
    description: "Connect to your home network from outside with PPTP.",
    sections: [
      {
        kind: "form",
        title: "PPTP VPN",
        form: "admin/pptpd?form=config",
        keep: ["remoteip", "samba_access", "unencrypted_access", "netbios_pass"],
        fields: [
          {
            key: "enabled",
            label: "VPN Server",
            hint: "Lets you connect to your home network from outside.",
            kind: "toggle",
            icon: Icon.Lock,
          },
          { key: "remoteip", label: "Client IP Addresses", kind: "text", icon: Icon.Network },
          { key: "samba_access", label: "Samba (Network Place) Access", kind: "toggle", icon: Icon.Folder },
          { key: "unencrypted_access", label: "Unencrypted Connections", kind: "toggle", icon: Icon.LockUnlocked },
        ],
      },
      {
        kind: "table",
        title: "Account List",
        form: "admin/pptpd?form=accounts",
        operation: "load",
        rowTitle: (r) => s(r.username),
        empty: "No accounts",
        edit: {
          key: "username",
          add: true,
          remove: true,
          fields: [
            { key: "username", label: "Username", kind: "text", icon: Icon.Person },
            { key: "password", label: "Password", kind: "text", icon: Icon.Key, secret: true },
          ],
        },
      },
    ],
  },

  // ---------- System Tools ----------
  {
    id: "time-settings",
    title: "Time Settings",
    icon: Icon.Clock,
    description: "Time zone and time servers, used by schedules and logs.",
    sections: [
      {
        kind: "form",
        title: "Settings",
        form: "admin/time?form=settings",
        keep: ["type", "date", "time", "time_format", "hour24_enable"],
        fields: [
          {
            key: "time",
            label: "Current Time",
            kind: "info",
            icon: Icon.Clock,
            format: (v, values) => [s(values.date), s(v)].filter(Boolean).join(" "),
          },
          {
            key: "timezone",
            label: "Time Zone",
            hint: "Used by schedules, logs and the reboot schedule.",
            kind: "select",
            icon: Icon.Globe,
            optionsFrom: "admin/time?form=timezone",
          },
          {
            key: "ntp_svr1",
            label: "NTP Server I",
            hint: "The time server the router asks first.",
            kind: "text",
            icon: Icon.Globe,
            placeholder: "pool.ntp.org",
          },
          {
            key: "ntp_svr2",
            label: "NTP Server II",
            hint: "A backup time server.",
            kind: "text",
            icon: Icon.Cloud,
            placeholder: "time.google.com",
          },
        ],
      },
      {
        kind: "form",
        title: "Daylight Saving Time",
        form: "admin/time?form=dst",
        fields: [{ key: "dst_status", label: "Running Status", kind: "info", icon: Icon.Sun }],
      },
    ],
  },
  {
    id: "led-control",
    title: "LED Control",
    icon: Icon.LightBulb,
    description: "The router's lights, with a night mode.",
    sections: [
      {
        kind: "form",
        title: "LED Status",
        form: "admin/ledgeneral?form=setting",
        fields: [
          {
            key: "enable",
            label: "LEDs",
            hint: "Turns the router's lights on or off.",
            kind: "toggle",
            icon: Icon.LightBulb,
          },
        ],
      },
      {
        kind: "form",
        title: "Night Mode",
        form: "admin/ledpm?form=setting",
        keep: ["show_led"],
        fields: [
          {
            key: "enable",
            label: "Night Mode",
            hint: "Turns the lights off between the two times below.",
            kind: "toggle",
            icon: Icon.Moon,
          },
          {
            key: "time_start",
            label: "LED Off From",
            kind: "text",
            icon: Icon.Clock,
            placeholder: "22:00",
            validate: hhmm,
          },
          {
            key: "time_end",
            label: "LED Off To",
            kind: "text",
            icon: Icon.Sun,
            placeholder: "06:00",
            validate: hhmm,
          },
        ],
      },
    ],
  },
  {
    id: "firmware-upgrade",
    title: "Firmware Upgrade",
    icon: Icon.Download,
    description: "Current firmware; check and upgrade online or from a file.",
    sections: [
      {
        kind: "form",
        title: "Device Information",
        form: "admin/firmware?form=upgrade",
        fields: [
          {
            key: "firmware_version",
            label: "Firmware Version",
            hint: "Check below for newer firmware, or download one from tp-link.com.",
            kind: "info",
            icon: Icon.Code,
          },
          { key: "hardware_version", label: "Hardware Version", kind: "info", icon: Icon.ComputerChip },
        ],
      },
    ],
    actions: [
      {
        title: "Check for Firmware Online",
        icon: Icon.MagnifyingGlass,
        form: "admin/cloud_account?form=cloud_upgrade",
        params: { operation: "read" },
        result: (d) =>
          d?.latest_version || d?.version
            ? `Latest firmware: ${s(d.latest_version ?? d.version)}`
            : "The router didn't report a newer firmware",
      },
      {
        title: "Upgrade Firmware Online",
        restarts: true,
        icon: Icon.Download,
        hint: "Downloads and installs the newest firmware from TP-Link; the router restarts.",
        confirm:
          "The router downloads and installs the new firmware, then restarts. Keep it powered on until it's back — about 5 minutes.",
        form: "admin/cloud_account?form=cloud_upgrade",
        params: { operation: "upgrade" },
        result: () => "Upgrading — the router restarts when it's done",
      },
      {
        title: "Upgrade from File…",
        restarts: true,
        icon: Icon.Upload,
        hint: "Installs a firmware file you downloaded from tp-link.com for this exact model and hardware version.",
        confirm:
          "Only use firmware for this exact model and hardware version. Don't unplug the router or close the Mac until it restarts — an interrupted upgrade can break the router.",
        form: "admin/firmware?form=save_upgrade",
        params: { operation: "firmware" },
        upload: { field: "image", title: "Firmware File" },
        then: { form: "admin/firmware?form=upgrade", params: { operation: "checklast" } },
        result: () => "Firmware sent — the router installs it and restarts",
      },
    ],
  },
  {
    id: "diagnostics",
    title: "Diagnostics",
    icon: Icon.WrenchScrewdriver,
    description: "Ping or traceroute from the router.",
    sections: [],
    actions: [
      {
        title: "Ping…",
        icon: Icon.Signal3,
        form: "admin/diag?form=diag",
        params: { type: "0" },
        screen: "diagnostics",
      },
      {
        title: "Traceroute…",
        icon: Icon.Shuffle,
        form: "admin/diag?form=diag",
        params: { type: "1" },
        screen: "diagnostics",
      },
    ],
  },
  {
    id: "backup-restore",
    title: "Backup & Restore",
    icon: Icon.HardDrive,
    description: "Save, restore or reset the router's settings.",
    sections: [],
    actions: [
      {
        title: "Back Up Settings",
        icon: Icon.Download,
        hint: "Saves all settings to a file in your Downloads folder.",
        form: "admin/firmware?form=config_multipart",
        params: { operation: "backup" },
        download: "config.bin",
      },
      {
        title: "Restore from File…",
        destructive: true,
        restarts: true,
        icon: Icon.Upload,
        hint: "Loads settings from a backup file; the router restarts.",
        confirm:
          "All current settings are replaced by the backup and the router restarts. Keep it powered on until it's back.",
        form: "admin/firmware?form=config_multipart",
        params: { operation: "restore" },
        upload: { field: "archive", title: "Backup File" },
        then: { form: "admin/firmware?form=config", params: { operation: "checklast" } },
        result: () => "Backup sent — the router restarts with those settings",
      },
      {
        title: "Factory Reset",
        destructive: true,
        restarts: true,
        icon: Icon.ExclamationMark,
        hint: "Erases every setting, including Wi-Fi names, passwords and the admin password.",
        confirm:
          "Every setting is erased and the router restarts with its default Wi-Fi name and password (printed on its label). You'll have to set it up again, including the admin password.",
        form: "admin/firmware?form=config",
        params: { operation: "factory", all: "true" },
        ignoreResponse: true,
        result: () => "Resetting — the router restarts with factory settings",
      },
    ],
  },
  {
    id: "reboot-schedule",
    title: "Reboot Schedule",
    icon: Icon.RotateClockwise,
    description: "Restarts the router automatically.",
    sections: [
      {
        kind: "form",
        title: "Reboot Schedule",
        form: "admin/reboot?form=set",
        fields: [
          {
            key: "enable",
            label: "Reboot Schedule",
            hint: "Restarts the router automatically at the time below.",
            kind: "toggle",
            icon: Icon.RotateClockwise,
          },
          {
            key: "time",
            label: "Reboot Time",
            hint: "24-hour time, e.g. 05:00. The router's clock and time zone are used.",
            kind: "text",
            icon: Icon.Clock,
            placeholder: "03:00",
            validate: hhmm,
          },
          {
            key: "cycle",
            label: "Repeat",
            hint: "Every day, or once a week on the day below.",
            kind: "select",
            icon: Icon.Repeat,
            options: [
              { value: "day", title: "Every Day" },
              { value: "week", title: "Every Week" },
            ],
          },
          {
            key: "day",
            label: "Day of the Week",
            showIf: (values) => values.cycle === "week",
            hint: "Used when Repeat is Every Week.",
            kind: "select",
            icon: Icon.Calendar,
            options: [
              { value: "Mon", title: "Monday" },
              { value: "Tue", title: "Tuesday" },
              { value: "Wed", title: "Wednesday" },
              { value: "Thu", title: "Thursday" },
              { value: "Fri", title: "Friday" },
              { value: "Sat", title: "Saturday" },
              { value: "Sun", title: "Sunday" },
            ],
          },
        ],
      },
    ],
  },
  {
    id: "administration",
    title: "Administration",
    icon: Icon.Crown,
    description: "Remote management and who can manage the router.",
    sections: [
      {
        kind: "form",
        title: "Remote Management",
        form: "admin/administration?form=remote",
        keep: ["http_port", "https_port", "managers"],
        fields: [
          {
            key: "enable",
            label: "Remote Management",
            hint: "Opens the router's admin page to the internet. Use a strong password.",
            kind: "toggle",
            icon: Icon.Globe,
            confirm: "The router's admin page becomes reachable from the internet. Use a strong password.",
          },
          { key: "web_address", label: "Web Address for Management", kind: "info", icon: Icon.Link },
          { key: "https_port", label: "HTTPS Port", kind: "text", icon: Icon.Hashtag, validate: number(1024, 65535) },
        ],
      },
      {
        kind: "form",
        title: "Local Management",
        form: "admin/administration?form=mode",
        fields: [
          {
            key: "mode",
            label: "Access for",
            kind: "info",
            icon: Icon.House,
            format: (v) => ({ all: "All Devices on the LAN", list: "Listed Devices Only" })[s(v)] ?? s(v),
          },
        ],
      },
      {
        kind: "table",
        title: "Online Devices",
        form: "admin/administration?form=view",
        operation: "load",
        rowTitle: (r) => s(r.name) || mac(r.mac),
        rowSubtitle: (r) => s(r.ip),
        rowTags: (r) => [mac(r.mac)],
      },
    ],
    actions: [
      {
        title: "Change Admin Password…",
        icon: Icon.Key,
        form: "admin/administration?form=account",
        params: {},
        screen: "admin-password",
      },
    ],
  },
  {
    id: "system-log",
    title: "System Log",
    icon: Icon.Document,
    description: "Recent router events.",
    sections: [
      {
        kind: "form",
        title: "Filter",
        form: "admin/syslog?form=filter",
        fields: [
          { key: "type", label: "Type", kind: "select", icon: Icon.Filter, optionsFrom: "admin/syslog?form=types" },
          {
            key: "level",
            label: "Level",
            kind: "select",
            icon: Icon.Exclamationmark,
            options: ["ALL", "EMERGENCY", "ALERT", "CRITICAL", "ERROR", "WARNING", "NOTICE", "INFO", "DEBUG"].map(
              (v) => ({
                value: v,
                title: titleWord(v.toLowerCase()),
              }),
            ),
          },
        ],
      },
      {
        kind: "form",
        title: "Mail Log",
        form: "admin/syslog?form=mail",
        sendAll: true,
        fields: [
          { key: "auto_mail", label: "Send Log Automatically", kind: "toggle", icon: Icon.Envelope },
          { key: "from", label: "From", kind: "text", icon: Icon.Person },
          { key: "to", label: "To", kind: "text", icon: Icon.PersonCircle },
          { key: "smtp_server", label: "SMTP Server", kind: "text", icon: Icon.Globe },
          { key: "every_day_time", label: "Every Day At", kind: "text", icon: Icon.Clock, validate: hhmm },
        ],
      },
      {
        kind: "table",
        title: "System Log",
        form: "admin/syslog?form=log",
        operation: "load",
        rowTitle: (r) => s(r.content),
        rowTags: (r) => [s(r.type), s(r.level), s(r.time)],
        limit: 200,
        clear: true,
      },
    ],
    actions: [
      {
        title: "Save Log",
        icon: Icon.Download,
        form: "admin/syslog?form=save_log",
        params: { operation: "save" },
        download: "syslog.txt",
      },
    ],
  },
  {
    id: "traffic-statistics",
    title: "Statistics",
    icon: Icon.LineChart,
    description: "Data used by each device since statistics were turned on.",
    sections: [
      {
        kind: "form",
        title: "Traffic Statistics",
        form: "admin/traffic?form=status",
        fields: [
          {
            key: "enable",
            label: "Traffic Statistics",
            hint: "Counts traffic per device. Slightly loads the router.",
            kind: "toggle",
            icon: Icon.BarChart,
          },
        ],
      },
      {
        kind: "table",
        title: "Traffic Statistics List",
        form: "admin/traffic?form=lists",
        operation: "load",
        rowTitle: (r) => s(r.ip).split("/")[0],
        rowSubtitle: (r) => mac(r.mac),
        rowTags: (r) => [
          formatBytesShort(Number(r.total_byte)),
          `${Number(r.total_pkt ?? 0).toLocaleString("en-US")} packets`,
        ],
        limit: 60,
        clear: true,
      },
    ],
  },
  {
    id: "system-parameters",
    title: "System Parameters",
    icon: Icon.Gear,
    description: "Advanced wireless and WAN parameters.",
    sections: [
      {
        kind: "form",
        title: "2.4 GHz Wireless",
        form: "admin/wireless?form=syspara_2g",
        sendAll: true,
        fields: [
          { key: "beacon_int", label: "Beacon Interval", kind: "text", icon: Icon.Signal3, validate: number(40, 1000) },
          { key: "rts", label: "RTS Threshold", kind: "text", icon: Icon.Ruler, validate: number(1, 2346) },
          { key: "dtim_period", label: "DTIM Interval", kind: "text", icon: Icon.Hourglass, validate: number(1, 15) },
          { key: "wpa_group_rekey", label: "Group Key Update Period (s)", kind: "text", icon: Icon.Key },
          { key: "wmm", label: "WMM", kind: "toggle", icon: Icon.Video },
          { key: "shortgi", label: "Short GI", kind: "toggle", icon: Icon.Bolt },
          { key: "isolate", label: "AP Isolation", kind: "toggle", icon: Icon.Shield },
        ],
      },
      {
        kind: "form",
        title: "5 GHz Wireless",
        form: "admin/wireless?form=syspara_5g",
        sendAll: true,
        fields: [
          { key: "beacon_int", label: "Beacon Interval", kind: "text", icon: Icon.Signal3, validate: number(40, 1000) },
          { key: "rts", label: "RTS Threshold", kind: "text", icon: Icon.Ruler, validate: number(1, 2346) },
          { key: "dtim_period", label: "DTIM Interval", kind: "text", icon: Icon.Hourglass, validate: number(1, 15) },
          { key: "wpa_group_rekey", label: "Group Key Update Period (s)", kind: "text", icon: Icon.Key },
          { key: "wmm", label: "WMM", kind: "toggle", icon: Icon.Video },
          { key: "shortgi", label: "Short GI", kind: "toggle", icon: Icon.Bolt },
          { key: "isolate", label: "AP Isolation", kind: "toggle", icon: Icon.Shield },
        ],
      },
      {
        kind: "form",
        title: "WAN",
        form: "admin/network?form=port_speed_current",
        fields: [
          {
            key: "speed",
            label: "Internet Port Speed",
            kind: "select",
            options: [
              { value: "auto", title: "Auto Negotiation" },
              { value: "1000F", title: "1000 Mbps Full Duplex" },
              { value: "100F", title: "100 Mbps Full Duplex" },
              { value: "100H", title: "100 Mbps Half Duplex" },
              { value: "10F", title: "10 Mbps Full Duplex" },
            ],
            confirm: RECONNECT,
            icon: Icon.Plug,
            format: (v) =>
              ({ "1000F": "1000 Mbps Full Duplex", "100F": "100 Mbps Full Duplex", auto: "Auto" })[s(v)] ?? s(v),
          },
        ],
      },
      {
        kind: "form",
        title: "NAT",
        form: "admin/nat?form=setting",
        sendAll: true,
        fields: [
          {
            key: "boost_enable",
            label: "NAT Boost",
            kind: "toggle",
            icon: Icon.Bolt,
            confirm: RESTART,
            restarts: true,
          },
        ],
      },
      {
        kind: "form",
        title: "DoS Protection Levels",
        form: "admin/security_settings?form=dos_setting",
        sendAll: true,
        fields: (["icmp", "udp", "syn"] as const).flatMap((kind) =>
          (["low", "middle", "high"] as const).map((level): FieldSpec => ({
            key: `${kind}_${level}`,
            label: `${kind.toUpperCase()} ${titleWord(level)} (packets/s)`,
            kind: "text",
            icon: Icon.Shield,
            validate: number(5, 7200),
          })),
        ),
      },
    ],
  },
  {
    id: "cwmp",
    title: "CWMP Settings",
    icon: Icon.Cloud,
    description: "Remote provisioning by a provider (TR-069).",
    sections: [
      {
        kind: "form",
        title: "CWMP",
        form: "admin/cwmp?form=cwmp_setting",
        sendAll: true,
        fields: [
          {
            key: "enable",
            label: "CWMP",
            hint: "TR-069 remote management by your provider.",
            kind: "text",
            icon: Icon.Cloud,
          },
          { key: "PeriodicInformEnable", label: "Periodic Inform", kind: "toggle", icon: Icon.Clock },
          { key: "PeriodicInformInterval", label: "Inform Interval (s)", kind: "text", icon: Icon.Hourglass },
        ],
      },
    ],
  },
];

/** A menu entry: a settings page above, a page another command already has, or one left to the web interface. */
export type MenuEntry =
  | { kind: "spec"; id: string }
  | {
      kind: "page";
      page: "status" | "dhcp" | "access-control" | "port-forwarding" | "vpn";
      title: string;
      icon: Icon;
      description: string;
    }
  | { kind: "web"; title: string; icon: Icon; description: string };

export interface MenuGroup {
  title: string;
  icon: Icon;
  entries: MenuEntry[];
}

/** The web interface's Advanced menu, top to bottom. */
export const PANEL_MENU: MenuGroup[] = [
  {
    title: "Status",
    icon: Icon.Heartbeat,
    entries: [
      {
        kind: "page",
        page: "status",
        title: "Status",
        icon: Icon.Heartbeat,
        description: "Internet, LAN, Wi-Fi and devices at a glance.",
      },
    ],
  },
  {
    title: "Network",
    icon: Icon.Network,
    entries: [
      { kind: "spec", id: "internet" },
      { kind: "spec", id: "lan" },
      { kind: "spec", id: "ipv6" },
      { kind: "spec", id: "iptv" },
      {
        kind: "page",
        page: "dhcp",
        title: "DHCP Server",
        icon: Icon.Tray,
        description: "DHCP server, address reservations and clients.",
      },
      { kind: "spec", id: "dynamic-dns" },
      { kind: "spec", id: "advanced-routing" },
      { kind: "spec", id: "operation-mode" },
    ],
  },
  {
    title: "Wireless",
    icon: Icon.Wifi,
    entries: [
      { kind: "spec", id: "wireless-settings" },
      { kind: "spec", id: "guest-network" },
      { kind: "spec", id: "wps" },
      { kind: "spec", id: "wireless-schedule" },
      { kind: "spec", id: "txbf" },
      { kind: "spec", id: "wireless-statistics" },
      { kind: "spec", id: "onemesh" },
    ],
  },
  {
    title: "Security",
    icon: Icon.Shield,
    entries: [
      { kind: "spec", id: "security-settings" },
      {
        kind: "page",
        page: "access-control",
        title: "Access Control",
        icon: Icon.MinusCircle,
        description: "Block devices, Block List and Allow List modes.",
      },
      { kind: "spec", id: "ip-mac-binding" },
      { kind: "spec", id: "parental-controls" },
    ],
  },
  {
    title: "NAT Forwarding",
    icon: Icon.ArrowRight,
    entries: [
      { kind: "spec", id: "alg" },
      {
        kind: "page",
        page: "port-forwarding",
        title: "Virtual Servers",
        icon: Icon.ArrowRightCircle,
        description: "Port forwarding rules.",
      },
      { kind: "spec", id: "port-triggering" },
      { kind: "spec", id: "dmz" },
      { kind: "spec", id: "upnp" },
      { kind: "spec", id: "qos" },
    ],
  },
  {
    title: "VPN Server",
    icon: Icon.Lock,
    entries: [
      { kind: "spec", id: "openvpn" },
      { kind: "spec", id: "pptp-vpn" },
      {
        kind: "page",
        page: "vpn",
        title: "VPN Connections",
        icon: Icon.Devices,
        description: "Clients connected to the VPN servers, and the VPN client.",
      },
    ],
  },
  {
    title: "System Tools",
    icon: Icon.Gear,
    entries: [
      { kind: "spec", id: "time-settings" },
      { kind: "spec", id: "led-control" },
      { kind: "spec", id: "diagnostics" },
      { kind: "spec", id: "firmware-upgrade" },
      { kind: "spec", id: "backup-restore" },
      { kind: "spec", id: "reboot-schedule" },
      { kind: "spec", id: "administration" },
      { kind: "spec", id: "system-log" },
      { kind: "spec", id: "traffic-statistics" },
      { kind: "spec", id: "system-parameters" },
      { kind: "spec", id: "cwmp" },
    ],
  },
];

function formatBytesShort(bytes: number): string | undefined {
  if (!Number.isFinite(bytes)) return undefined;
  const units = ["B", "KB", "MB", "GB", "TB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  return `${value < 10 && unit > 0 ? value.toFixed(1) : Math.round(value)} ${units[unit]}`;
}
