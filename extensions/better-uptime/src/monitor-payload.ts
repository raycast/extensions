export type MonitorType =
  | "status"
  | "expected_status_code"
  | "keyword"
  | "keyword_absence"
  | "ping"
  | "tcp"
  | "udp"
  | "smtp"
  | "pop"
  | "imap"
  | "dns";

export interface MonitorFormValues {
  monitor_type: string;
  url: string;
  pronounceable_name: string;
  required_keyword: string;
  expected_status_codes: string;
  port: string;
  request_body: string;
  check_frequency: string;
  http_timeout: string;
  host_timeout: string;
  regions: string[];
  monitor_group_id: string;
  email: boolean;
  sms: boolean;
  call: boolean;
  push: boolean;
}

export const httpMonitorTypes = ["status", "expected_status_code", "keyword", "keyword_absence"];
export const allRegions = ["us", "eu", "as", "au"];

// What a new monitor starts with, in the form and in the AI tool
export const defaultMonitorValues: MonitorFormValues = {
  monitor_type: "status",
  url: "",
  pronounceable_name: "",
  required_keyword: "",
  expected_status_codes: "",
  port: "",
  request_body: "",
  check_frequency: "180",
  http_timeout: "30",
  host_timeout: "5000",
  regions: allRegions,
  monitor_group_id: "",
  email: true,
  sms: false,
  call: false,
  push: false,
};

// Mail monitors check these ports when none are given
export const defaultPorts: Record<string, string> = {
  smtp: "25,465,587",
  pop: "110,995",
  imap: "143,993",
};

export const isHttpType = (type: string) => httpMonitorTypes.includes(type);
export const needsKeyword = (type: string) => ["keyword", "keyword_absence", "udp"].includes(type);
export const needsStatusCodes = (type: string) => type === "expected_status_code";
export const needsPort = (type: string) => ["tcp", "udp", "smtp", "pop", "imap"].includes(type);
export const hasDefaultPorts = (type: string) => type in defaultPorts;
export const usesRequestBody = (type: string) => ["dns", "udp"].includes(type);

// HTTP monitors take a full URL, so "raycast.com" becomes "https://raycast.com"
export function toMonitorUrl(value: string) {
  const trimmed = value.trim();
  return /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

// Every other monitor takes a bare host, so "https://raycast.com/pricing" becomes "raycast.com"
export function toMonitorHost(value: string) {
  const host = value
    .trim()
    .replace(/^[a-z][a-z0-9+.-]*:\/\//i, "")
    .replace(/[/?#].*$/, "");

  // An IPv6 address in brackets, with or without a port, like "[2001:db8::1]:443"
  const bracketed = host.match(/^\[([^\]]+)\](?::\d+)?$/);
  if (bracketed) return bracketed[1];

  // A bare IPv6 address has several colons, so its last part isn't a port
  if ((host.match(/:/g) ?? []).length > 1) return host;

  return host.replace(/:\d+$/, "");
}

export function parseList(value: string) {
  return value
    .split(/[\s,]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

export function validateUrl(value: string | undefined, type: string) {
  const trimmed = value?.trim();
  if (!trimmed) return "The item is required";

  if (isHttpType(type)) {
    try {
      const url = new URL(toMonitorUrl(trimmed));
      if (!["http:", "https:"].includes(url.protocol)) return "Use an http or https URL";
      if (!url.hostname.includes(".") && url.hostname !== "localhost")
        return "Enter a full URL, like https://raycast.com";
    } catch {
      return "Enter a full URL, like https://raycast.com";
    }
    return undefined;
  }

  if (!toMonitorHost(trimmed) || /\s/.test(toMonitorHost(trimmed))) return "Enter a host, like raycast.com";
  return undefined;
}

export function validateStatusCodes(value: string | undefined, type: string) {
  if (!needsStatusCodes(type)) return undefined;

  const codes = parseList(value ?? "");
  if (codes.length === 0) return "Enter at least one status code";

  const invalid = codes.find((code) => !/^\d{3}$/.test(code) || Number(code) < 100 || Number(code) > 599);
  return invalid ? `"${invalid}" isn't a status code between 100 and 599` : undefined;
}

export function validatePort(value: string | undefined, type: string) {
  if (!needsPort(type)) return undefined;

  const ports = parseList(value ?? "");
  if (ports.length === 0) return hasDefaultPorts(type) ? undefined : "The item is required";
  if (!hasDefaultPorts(type) && ports.length > 1) return "Enter a single port";

  const invalid = ports.find((port) => !/^\d+$/.test(port) || Number(port) < 1 || Number(port) > 65535);
  if (invalid) return `"${invalid}" isn't a port between 1 and 65535`;

  if (hasDefaultPorts(type)) {
    const allowed = defaultPorts[type].split(",");
    const unsupported = ports.find((port) => !allowed.includes(port));
    if (unsupported) return `Use ${allowed.join(", ").replace(/, ([^,]*)$/, " or $1")}`;
  }

  return undefined;
}

export function validateKeyword(value: string | undefined, type: string) {
  return needsKeyword(type) && !value?.trim() ? "The item is required" : undefined;
}

export function validateRequestBody(value: string | undefined, type: string) {
  return type === "dns" && !value?.trim() ? "The item is required" : undefined;
}

// Only sends the fields that apply to the chosen monitor type
export function buildMonitorPayload(values: MonitorFormValues) {
  const type = values.monitor_type;
  const regions = values.regions ?? [];

  const payload: Record<string, unknown> = {
    monitor_type: type,
    url: isHttpType(type) ? toMonitorUrl(values.url) : toMonitorHost(values.url),
    check_frequency: Number(values.check_frequency),
    // HTTP monitors take the timeout in seconds, and the others in milliseconds
    request_timeout: Number(isHttpType(type) ? values.http_timeout : values.host_timeout),
    email: values.email,
    sms: values.sms,
    call: values.call,
    push: values.push,
  };

  if (values.pronounceable_name?.trim()) payload.pronounceable_name = values.pronounceable_name.trim();
  if (values.monitor_group_id) payload.monitor_group_id = values.monitor_group_id;
  if (needsKeyword(type)) payload.required_keyword = values.required_keyword.trim();
  if (needsStatusCodes(type)) payload.expected_status_codes = parseList(values.expected_status_codes).map(Number);
  if (needsPort(type)) payload.port = parseList(values.port).join(",") || defaultPorts[type];
  if (usesRequestBody(type) && values.request_body?.trim()) payload.request_body = values.request_body.trim();

  // Leaving the regions out checks from all of them
  if (regions.length > 0 && regions.length < allRegions.length) payload.regions = regions;

  return payload;
}
