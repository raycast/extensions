import { TOTP, URI } from "otpauth";
import { basename } from "path";
import { domainToUnicode } from "url";
import { appFor } from "swift:../swift";
import {
  APP_EXTENSION_PATTERN,
  ESCAPED_CHAR_PATTERN,
  FIELD_PATTERN,
  FOLDED_LINE_PATTERN,
  HIERARCHICAL_PATTERN,
  ICS_DATE_PATTERN,
  LOOKALIKE_SCRIPT_PATTERN,
  VCARD_PATTERN,
  VEVENT_PATTERN,
} from "./constants";
import type { QrCode } from "./types";

const unescape = (text: string) => text.replace(ESCAPED_CHAR_PATTERN, "$1");

const fieldsOf = (value: string): Record<string, string> =>
  Object.fromEntries(
    [...value.slice(value.indexOf(":") + 1).matchAll(FIELD_PATTERN)].map(([, key, text]) => [
      key.toUpperCase(),
      unescape(text),
    ]),
  );

const propertyOf = (value: string, name: string) =>
  unescape(
    value
      .replace(FOLDED_LINE_PATTERN, "")
      .match(new RegExp(`^${name}(?:;[^:\\n]*)?:(.*)$`, "mi"))?.[1]
      ?.trim() ?? "",
  );

const icsDateOf = (text: string) => {
  const match = text.match(ICS_DATE_PATTERN);
  if (!match) return "";
  const [, year, month, day, hour = "0", minute = "0", second = "0", utc] = match;
  const parts = [Number(year), Number(month) - 1, Number(day), Number(hour), Number(minute), Number(second)] as const;
  return (utc ? new Date(Date.UTC(...parts)) : new Date(...parts)).toISOString();
};

const nameOf = (family = "", given = "") => `${given} ${family}`.trim();

const parseOtp = (value: string) => {
  try {
    const otp = URI.parse(value);
    return otp instanceof TOTP ? { issuer: otp.issuer, account: otp.label } : undefined;
  } catch {
    return undefined;
  }
};

const parseVcard = (value: string) => ({
  name: propertyOf(value, "FN") || nameOf(...propertyOf(value, "N").split(";")),
  phone: propertyOf(value, "TEL"),
  email: propertyOf(value, "EMAIL"),
});

const parseEvent = (value: string) => ({
  title: propertyOf(value, "SUMMARY"),
  start: icsDateOf(propertyOf(value, "DTSTART")),
  end: icsDateOf(propertyOf(value, "DTEND")),
  location: propertyOf(value, "LOCATION"),
});

const parseApp = async (value: string) => {
  const appPath = (await appFor(value)) ?? "";
  if (!appPath && !HIERARCHICAL_PATTERN.test(value)) return undefined;
  return { appPath, appName: appPath ? basename(appPath).replace(APP_EXTENSION_PATTERN, "") : "" };
};

export const classify = async (value: string): Promise<QrCode> => {
  const url = URL.canParse(value) ? new URL(value) : undefined;
  const param = (name: string) => url?.searchParams.get(name) ?? "";
  const path = decodeURIComponent(url?.pathname ?? "");

  switch (url?.protocol) {
    case "http:":
    case "https:": {
      const domain = domainToUnicode(url.hostname);
      return {
        type: "url",
        value,
        domain,
        secure: url.protocol === "https:",
        lookalike: LOOKALIKE_SCRIPT_PATTERN.test(domain),
      };
    }
    case "wifi:": {
      const fields = fieldsOf(value);
      return { type: "wifi", value, ssid: fields.S ?? "", password: fields.P ?? "", security: fields.T || "None" };
    }
    case "otpauth:": {
      const otp = parseOtp(value);
      if (otp) return { type: "otp", value, ...otp };
      break;
    }
    case "mailto:":
      return { type: "email", value, address: path, subject: param("subject"), body: param("body") };
    case "matmsg:": {
      const fields = fieldsOf(value);
      return { type: "email", value, address: fields.TO ?? "", subject: fields.SUB ?? "", body: fields.BODY ?? "" };
    }
    case "sms:":
      return { type: "sms", value, number: path, message: param("body") };
    case "smsto:": {
      const [, number = "", ...message] = value.split(":");
      return { type: "sms", value, number, message: message.join(":") };
    }
    case "tel:":
      return { type: "phone", value, number: path };
    case "geo:": {
      const [latitude = "", longitude = ""] = path.split(";")[0].split(",");
      return { type: "location", value, latitude, longitude, label: param("q") };
    }
    case "mecard:": {
      const fields = fieldsOf(value);
      return {
        type: "contact",
        value,
        name: nameOf(...(fields.N ?? "").split(",")),
        phone: fields.TEL ?? "",
        email: fields.EMAIL ?? "",
      };
    }
  }

  if (VCARD_PATTERN.test(value)) return { type: "contact", value, ...parseVcard(value) };
  if (VEVENT_PATTERN.test(value)) return { type: "event", value, ...parseEvent(value) };
  const app = url ? await parseApp(value) : undefined;
  if (app) return { type: "app", value, ...app };
  return { type: "text", value };
};
