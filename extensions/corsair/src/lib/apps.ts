import { Icon, Image } from "@raycast/api";

export const HUB_URL = "https://hub.corsair.dev";

export const hubLinks = {
  home: `${HUB_URL}/me`,
  apps: `${HUB_URL}/me`,
  routines: `${HUB_URL}/me/workflows`,
  billing: `${HUB_URL}/me/billing`,
  activity: `${HUB_URL}/me/activity`,
};

// Corsair's own apps, and brands a capital letter alone gets wrong.
const NAMES: Record<string, string> = {
  pm: "Issues",
  crm: "CRM",
  files: "Files",
  skills: "Skills",
  loops: "Loops",
  assistant: "Assistant",
  github: "GitHub",
  gitlab: "GitLab",
  hubspot: "HubSpot",
  pagerduty: "PagerDuty",
  posthog: "PostHog",
  whatsapp: "WhatsApp",
  onedrive: "OneDrive",
  googlecalendar: "Google Calendar",
  googledocs: "Google Docs",
  googledrive: "Google Drive",
  googlesheets: "Google Sheets",
  googleslides: "Google Slides",
  googlemeet: "Google Meet",
  youtube: "YouTube",
  linkedin: "LinkedIn",
  clickup: "ClickUp",
  openai: "OpenAI",
  elevenlabs: "ElevenLabs",
  tinyfish: "TinyFish",
  contextdev: "Context.dev",
  dataforseo: "DataForSEO",
  anyapi: "AnyAPI",
  tikhub: "TikHub",
  litescrape: "LiteScrape",
  openseo: "OpenSEO",
  hunterio: "Hunter",
  typesafe: "TypeSafe",
  onepassword: "1Password",
  pg: "Postgres",
  twitter: "X",
  hackernews: "Hacker News",
  airtable: "Airtable",
  sendgrid: "SendGrid",
  mailchimp: "Mailchimp",
};

export function appName(id: string | undefined, fallback?: string): string {
  if (!id) return fallback ?? "App";
  return NAMES[id] ?? fallback ?? id.charAt(0).toUpperCase() + id.slice(1);
}

const FALLBACK_ICONS: Record<string, Icon> = {
  pm: Icon.CheckList,
  crm: Icon.TwoPeople,
  files: Icon.Folder,
  skills: Icon.Stars,
  loops: Icon.Repeat,
  assistant: Icon.SpeechBubble,
};

/** The app's own icon, which Hub serves for every app id. */
export function appIcon(id: string | undefined): Image.ImageLike {
  if (!id || !/^[a-z0-9]+$/.test(id)) return Icon.AppWindowGrid2x2;
  return { source: `${HUB_URL}/plugin-icons/${id}`, fallback: FALLBACK_ICONS[id] ?? Icon.AppWindowGrid2x2 };
}
