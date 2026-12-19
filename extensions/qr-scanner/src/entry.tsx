import {
  Action,
  ActionPanel,
  Clipboard,
  Color,
  environment,
  getPreferenceValues,
  Icon,
  Image,
  Keyboard,
  List,
  open,
  openExtensionPreferences,
  showHUD,
} from "@raycast/api";
import { getFavicon, showFailureToast } from "@raycast/utils";
import { execFile } from "child_process";
import { mkdirSync, writeFileSync } from "fs";
import { TOTP, URI } from "otpauth";
import { join } from "path";
import { useEffect, useState } from "react";
import { promisify } from "util";
import {
  CONTACT_FILE,
  COPY,
  EVENT_FILE,
  NETWORKSETUP,
  SAVE_LABELS,
  SAVE_NOTES,
  TYPE_ICONS,
  TYPE_LABELS,
  URL_SCHEME_PATTERN,
  VCALENDAR_PATTERN,
  VCARD_PATTERN,
  WARNING_ICON,
  WIFI_DEVICE_PATTERN,
} from "./constants";
import type { Entry, EntryOf, Primary, Row } from "./types";

const run = promisify(execFile);

const totpOf = (value: string) => URI.parse(value) as TOTP;

const secondsLeft = (totp: TOTP) => totp.period - (Math.floor(Date.now() / 1000) % totp.period);

const dateText = (iso: string) => (iso ? new Date(iso).toLocaleString() : "");

const coordinatesOf = (entry: EntryOf<"location">) => `${entry.latitude}, ${entry.longitude}`;

const supportFile = (name: string, content: string) => {
  mkdirSync(environment.supportPath, { recursive: true });
  const path = join(environment.supportPath, name);
  writeFileSync(path, content);
  return path;
};

const vcardOf = (entry: EntryOf<"contact">) =>
  VCARD_PATTERN.test(entry.value)
    ? entry.value
    : [
        "BEGIN:VCARD",
        "VERSION:3.0",
        `FN:${entry.name}`,
        `TEL:${entry.phone}`,
        `EMAIL:${entry.email}`,
        "END:VCARD",
      ].join("\n");

const calendarOf = (entry: EntryOf<"event">) =>
  VCALENDAR_PATTERN.test(entry.value)
    ? entry.value
    : ["BEGIN:VCALENDAR", "VERSION:2.0", entry.value, "END:VCALENDAR"].join("\n");

const mailtoOf = (entry: EntryOf<"email">) =>
  `mailto:${entry.address}?subject=${encodeURIComponent(entry.subject)}&body=${encodeURIComponent(entry.body)}`;

const smsOf = (entry: EntryOf<"sms">) =>
  `sms:${entry.number}${entry.message ? `?body=${encodeURIComponent(entry.message)}` : ""}`;

const mapsOf = (entry: EntryOf<"location">) =>
  `maps://?ll=${entry.latitude},${entry.longitude}&q=${encodeURIComponent(entry.label || coordinatesOf(entry))}`;

const opening = (
  title: string,
  icon: Icon,
  target: () => string,
  hud: string,
  app?: Parameters<typeof open>[1],
): Primary => ({
  title,
  icon,
  run: async (note = "") => {
    await open(target(), app);
    await showHUD(`${hud}${note}`);
  },
});

const copying = (title: string, content: () => string, hud = COPY.copied): Primary => ({
  title,
  icon: Icon.Clipboard,
  run: async (note = "") => {
    await Clipboard.copy(content());
    await showHUD(`${hud}${note}`);
  },
});

const openLink = (entry: EntryOf<"url">) => {
  const { browser } = getPreferenceValues<ExtensionPreferences>();
  return opening(
    "Open in Browser",
    Icon.Globe,
    () => entry.value,
    `${COPY.openedIn} ${browser?.name ?? COPY.yourBrowser}`,
    browser,
  );
};

const primaryOf = (entry: Entry): Primary => {
  const { urlAction } = getPreferenceValues<ExtensionPreferences>();

  switch (entry.type) {
    case "url":
      if (urlAction !== "open") return copying("Copy Link", () => entry.value);
      return entry.lookalike ? copying("Copy Link", () => entry.value, COPY.lookalikeCopied) : openLink(entry);
    case "wifi":
      return copying(entry.password ? "Copy Password" : "Copy Network Name", () => entry.password || entry.ssid);
    case "otp":
      return copying("Copy Code", () => totpOf(entry.value).generate());
    case "contact":
      return opening(
        "Save to Contacts",
        Icon.Person,
        () => supportFile(CONTACT_FILE, vcardOf(entry)),
        `${COPY.openedIn} ${COPY.contacts}`,
      );
    case "email":
      return opening("Open in Mail", Icon.Envelope, () => mailtoOf(entry), `${COPY.openedIn} ${COPY.mail}`);
    case "sms":
      return opening("Open in Messages", Icon.Message, () => smsOf(entry), `${COPY.openedIn} ${COPY.messages}`);
    case "phone":
      return opening("Call", Icon.Phone, () => `tel:${entry.number}`, `${COPY.calling} ${entry.number}`);
    case "location":
      return opening("Open in Maps", Icon.Pin, () => mapsOf(entry), `${COPY.openedIn} ${COPY.maps}`);
    case "event":
      return opening(
        "Add to Calendar",
        Icon.Calendar,
        () => supportFile(EVENT_FILE, calendarOf(entry)),
        `${COPY.openedIn} ${COPY.calendar}`,
      );
    case "app":
      return entry.appPath
        ? opening(`Open in ${entry.appName}`, Icon.AppWindow, () => entry.value, `${COPY.openedIn} ${entry.appName}`)
        : copying("Copy Link", () => entry.value);
    case "text":
      return copying("Copy Text", () => entry.value);
  }
};

export const runDefaultAction = (entry: Entry) => primaryOf(entry).run(SAVE_NOTES[entry.saveState]);

const joinWifi = async (entry: EntryOf<"wifi">) => {
  try {
    const ports = (await run(NETWORKSETUP, ["-listallhardwareports"])).stdout;
    const device = ports.match(WIFI_DEVICE_PATTERN)?.[1] ?? "en0";
    const password = entry.password ? [entry.password] : [];
    const { stdout } = await run(NETWORKSETUP, ["-setairportnetwork", device, entry.ssid, ...password]);
    if (stdout.trim()) throw new Error(stdout.trim());
    await showHUD(`${COPY.joined} ${entry.ssid}`);
  } catch (error) {
    await showFailureToast(error, { title: COPY.joinFailed });
  }
};

const iconOf = (entry: Entry): Image.ImageLike => {
  if (entry.type === "url") return getFavicon(entry.value, { fallback: Icon.Link });
  if (entry.type === "app" && entry.appPath) return { fileIcon: entry.appPath };
  return TYPE_ICONS[entry.type];
};

const titleOf = (entry: Entry) => {
  switch (entry.type) {
    case "url":
      return entry.value.replace(URL_SCHEME_PATTERN, "");
    case "wifi":
      return entry.ssid;
    case "otp":
      return entry.issuer ? `${entry.issuer} (${entry.account})` : entry.account;
    case "contact":
      return entry.name || entry.phone || entry.email;
    case "email":
      return entry.address;
    case "sms":
    case "phone":
      return entry.number;
    case "location":
      return entry.label || coordinatesOf(entry);
    case "event":
      return entry.title || COPY.untitledEvent;
    case "app":
    case "text":
      return entry.value.split("\n")[0];
  }
};

const markdownOf = (entry: Entry) => {
  switch (entry.type) {
    case "otp":
      return `# ${totpOf(entry.value).generate()}`;
    case "email":
      return `## ${entry.address}\n\n${entry.body}`;
    case "sms":
      return `## ${entry.number}\n\n${entry.message}`;
    case "url":
    case "app":
    case "text":
      return "```\n" + entry.value + "\n```";
    default:
      return `## ${titleOf(entry)}`;
  }
};

const rowsOf = (entry: Entry): Row[] => {
  switch (entry.type) {
    case "url":
      return [
        { title: "Domain", text: entry.domain },
        {
          title: "Secure",
          text: entry.secure ? "HTTPS" : COPY.plainHttp,
          icon: entry.secure
            ? { source: Icon.Lock, tintColor: Color.Green }
            : { source: Icon.LockUnlocked, tintColor: Color.Orange },
        },
        ...(entry.lookalike ? [{ title: "Warning", text: COPY.lookalike, icon: WARNING_ICON }] : []),
      ];
    case "wifi":
      return [
        { title: "Network", text: entry.ssid },
        { title: "Security", text: entry.security },
        { title: "Password", text: entry.password ? "Hidden" : "None" },
      ];
    case "otp":
      return [
        { title: "Issuer", text: entry.issuer || "Unknown" },
        { title: "Account", text: entry.account },
        { title: "Expires In", text: `${secondsLeft(totpOf(entry.value))}s` },
      ];
    case "contact":
      return [
        { title: "Phone", text: entry.phone },
        { title: "Email", text: entry.email },
      ];
    case "email":
      return [
        { title: "To", text: entry.address },
        { title: "Subject", text: entry.subject },
      ];
    case "location":
      return [
        { title: "Latitude", text: entry.latitude },
        { title: "Longitude", text: entry.longitude },
      ];
    case "event":
      return [
        { title: "Starts", text: dateText(entry.start) },
        { title: "Ends", text: dateText(entry.end) },
        { title: "Location", text: entry.location },
      ];
    case "app":
      return [{ title: "Opens In", text: entry.appName || COPY.noApp }];
    default:
      return [];
  }
};

const EntryDetail = ({ entry }: { entry: Entry }) => {
  const [, setTick] = useState(0);

  useEffect(() => {
    if (entry.type !== "otp") return;
    const timer = setInterval(() => setTick((tick) => tick + 1), 1000);
    return () => clearInterval(timer);
  }, [entry.type]);

  return (
    <List.Item.Detail
      markdown={markdownOf(entry)}
      metadata={
        <List.Item.Detail.Metadata>
          <List.Item.Detail.Metadata.Label title="Type" text={TYPE_LABELS[entry.type]} />
          {rowsOf(entry)
            .filter((row) => row.text)
            .map((row) => (
              <List.Item.Detail.Metadata.Label key={row.title} title={row.title} text={row.text} icon={row.icon} />
            ))}
          <List.Item.Detail.Metadata.Separator />
          <List.Item.Detail.Metadata.Label title="Scanned" text={dateText(entry.scannedAt)} />
          <List.Item.Detail.Metadata.Label title="Saved" text={SAVE_LABELS[entry.saveState]} />
        </List.Item.Detail.Metadata>
      }
    />
  );
};

const SecondaryActions = ({ entry }: { entry: Entry }) => {
  const { urlAction } = getPreferenceValues<ExtensionPreferences>();

  switch (entry.type) {
    case "url":
      return (
        <>
          {urlAction === "open" ? (
            <Action.CopyToClipboard title="Copy Link" content={entry.value} />
          ) : (
            <Action title="Open in Browser" icon={Icon.Globe} onAction={() => openLink(entry).run()} />
          )}
          <Action.CopyToClipboard title="Copy Domain" content={entry.domain} shortcut={Keyboard.Shortcut.Common.Copy} />
        </>
      );
    case "wifi":
      return (
        <>
          <Action title="Join Network" icon={Icon.Wifi} onAction={() => joinWifi(entry)} />
          {entry.password && <Action.CopyToClipboard title="Copy Network Name" content={entry.ssid} />}
        </>
      );
    case "otp":
      return <Action title="Open in Password Manager" icon={Icon.Key} onAction={() => open(entry.value)} />;
    case "contact":
      return (
        <>
          {entry.name && <Action.CopyToClipboard title="Copy Name" content={entry.name} />}
          {entry.phone && <Action.CopyToClipboard title="Copy Phone" content={entry.phone} />}
          {entry.email && <Action.CopyToClipboard title="Copy Email" content={entry.email} />}
        </>
      );
    case "email":
      return <Action.CopyToClipboard title="Copy Address" content={entry.address} />;
    case "sms":
      return (
        <>
          <Action.CopyToClipboard title="Copy Number" content={entry.number} />
          {entry.message && <Action.CopyToClipboard title="Copy Message" content={entry.message} />}
        </>
      );
    case "phone":
      return <Action.CopyToClipboard title="Copy Number" content={entry.number} />;
    case "location":
      return <Action.CopyToClipboard title="Copy Coordinates" content={coordinatesOf(entry)} />;
    case "event":
      return entry.title ? <Action.CopyToClipboard title="Copy Title" content={entry.title} /> : null;
    case "app":
      return entry.appPath ? <Action.CopyToClipboard title="Copy Link" content={entry.value} /> : null;
    case "text":
      return <Action.Paste title="Paste to Front App" content={entry.value} />;
  }
};

export const EntryItem = ({ entry, onDelete }: { entry: Entry; onDelete?: () => void }) => {
  const primary = primaryOf(entry);

  return (
    <List.Item
      icon={iconOf(entry)}
      title={titleOf(entry)}
      keywords={[entry.value]}
      accessories={[
        ...(entry.type === "url" && entry.lookalike ? [{ icon: WARNING_ICON, tooltip: COPY.lookalike }] : []),
        { text: TYPE_LABELS[entry.type] },
      ]}
      detail={<EntryDetail entry={entry} />}
      actions={
        <ActionPanel>
          <Action title={primary.title} icon={primary.icon} onAction={() => primary.run()} />
          <SecondaryActions entry={entry} />
          <ActionPanel.Section>
            {entry.saveState === "history-off" && (
              <Action title="Turn on History" icon={Icon.Gear} onAction={openExtensionPreferences} />
            )}
            {entry.saveState === "otp-off" && (
              <Action title="Turn on 2FA Saving" icon={Icon.Gear} onAction={openExtensionPreferences} />
            )}
            {onDelete && (
              <Action
                title="Delete"
                icon={Icon.Trash}
                style={Action.Style.Destructive}
                shortcut={Keyboard.Shortcut.Common.Remove}
                onAction={onDelete}
              />
            )}
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
};
