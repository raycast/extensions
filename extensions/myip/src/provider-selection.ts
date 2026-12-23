import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { Provider } from "./public-ip";

export type ProviderChoice = "auto" | Provider;
export const PROVIDER_CHOICES: { value: ProviderChoice; title: string }[] = [
  { value: "auto", title: "Auto (System Region)" },
  { value: "ipify", title: "ipify (IPv4 and IPv6)" },
  { value: "ipip", title: "IPIP (IPv4 only)" },
  { value: "custom", title: "Custom HTTPS Endpoint" },
];

function isChoice(value: unknown): value is ProviderChoice {
  return value === "ipw" || PROVIDER_CHOICES.some((provider) => provider.value === value);
}

/** Existing in-command selections are authoritative; preferences are the fallback. */
export function chooseProvider(saved: unknown, preference: unknown): ProviderChoice {
  return isChoice(saved) ? saved : isChoice(preference) ? preference : "auto";
}

export function resolveProvider(choice: ProviderChoice, region?: string): Provider {
  if (choice !== "auto") return choice;
  return region?.toUpperCase() === "CN" ? "ipip" : "ipify";
}

export function providerLabel(choice: ProviderChoice, region?: string): string {
  if (choice === "ipw") return "IPW (Retired)";
  if (choice !== "auto") return PROVIDER_CHOICES.find((provider) => provider.value === choice)?.title ?? choice;
  return `Auto (System Region: ${region ?? "Unknown"} → ${resolveProvider("auto", region)})`;
}

/** Read explicit locale region only; never infer region from language. */
export function regionFromLocale(value: string): string | undefined {
  const clean = value.trim();
  const override =
    clean.match(/(?:^|[@;])rg=([a-z]{2})zzzz(?:;|$)/i)?.[1] ?? clean.match(/-rg-([a-z]{2})zzzz(?:-|$)/i)?.[1];
  if (override) return override.toUpperCase();
  try {
    return new Intl.Locale(clean.split("@")[0].replaceAll("_", "-")).region;
  } catch {
    return undefined;
  }
}

export function windowsRegionFromRegistry(value: string): string | undefined {
  return value.match(/^\s*Name\s+REG_SZ\s+([a-z]{2})\s*$/im)?.[1].toUpperCase();
}

const exec = promisify(execFile);

/** Local settings only; no network request or IP geolocation. */
export async function getSystemRegion(): Promise<string | undefined> {
  try {
    if (process.platform === "darwin") {
      const { stdout } = await exec("/usr/bin/defaults", ["read", "-g", "AppleLocale"], {
        timeout: 1500,
        maxBuffer: 4096,
      });
      const region = regionFromLocale(stdout);
      if (region) return region;
    } else if (process.platform === "win32") {
      const { stdout } = await exec("reg.exe", ["query", "HKCU\\Control Panel\\International\\Geo", "/v", "Name"], {
        timeout: 1500,
        maxBuffer: 4096,
        windowsHide: true,
      });
      const region = windowsRegionFromRegistry(stdout);
      if (region) return region;
    }
  } catch {
    // If system settings are unavailable, use the runtime's explicit locale region.
  }
  return regionFromLocale(Intl.DateTimeFormat().resolvedOptions().locale);
}
