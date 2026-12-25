import { doesDomainMatchPattern } from "./event";

export interface MeetingProvider {
  id: string;
  title: string;
  // Hostname used to check the provider against the "Conference Domains" preference
  domain: string;
  // URL that starts a new ad-hoc meeting (or opens the new-meeting form)
  newMeetingUrl: string;
}

export const MEETING_PROVIDERS: MeetingProvider[] = [
  {
    id: "google-meet",
    title: "Google Meet",
    domain: "meet.google.com",
    newMeetingUrl: "https://meet.google.com/new",
  },
  {
    id: "zoom",
    title: "Zoom",
    domain: "zoom.us",
    newMeetingUrl: "https://zoom.us/start/videomeeting",
  },
  {
    id: "microsoft-teams",
    title: "Microsoft Teams",
    domain: "teams.microsoft.com",
    newMeetingUrl: "https://teams.microsoft.com/l/meeting/new",
  },
];

// Providers whose domain is enabled in the "Conference Domains" preference.
// Falls back to every provider when none of them is enabled.
export function getAvailableProviders(conferenceDomains: string[]): MeetingProvider[] {
  const available = MEETING_PROVIDERS.filter((provider) =>
    conferenceDomains.some((pattern) => doesDomainMatchPattern(provider.domain, pattern)),
  );
  return available.length > 0 ? available : MEETING_PROVIDERS;
}
