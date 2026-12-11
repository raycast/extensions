import { Color, Icon } from "@raycast/api";

export const apiUrl = "https://incidents.betterstack.com/api";

// Each resource has its own API version. These are the latest ones Better Stack documents.
export const endpoints = {
  monitors: "/v4/monitors",
  monitorGroups: "/v3/monitor-groups",
  heartbeats: "/v4/heartbeats",
  heartbeatGroups: "/v3/heartbeat-groups",
  incidents: "/v8/incidents",
  onCallSchedules: "/v5/on-call-schedules",
};

export const statusMap = {
  paused: {
    source: Icon.Pause,
    tintColor: Color.Orange,
  },
  pending: {
    source: Icon.Clock,
    tintColor: Color.SecondaryText,
  },
  maintenance: {
    source: Icon.CircleEllipsis,
    tintColor: Color.Blue,
  },
  up: {
    source: Icon.CheckCircle,
    tintColor: Color.Green,
  },
  validating: {
    source: Icon.QuestionMarkCircle,
    tintColor: Color.Yellow,
  },
  down: {
    source: Icon.XMarkCircle,
    tintColor: Color.Red,
  },
} as { [key: string]: { source: Icon; tintColor: Color } };

export const incidentStatusMap = {
  Unconfirmed: {
    source: Icon.QuestionMarkCircle,
    tintColor: Color.SecondaryText,
  },
  Started: {
    source: Icon.ExclamationMark,
    tintColor: Color.Red,
  },
  Acknowledged: {
    source: Icon.Eye,
    tintColor: Color.Orange,
  },
  Resolved: {
    source: Icon.CheckCircle,
    tintColor: Color.Green,
  },
  Validating: {
    source: Icon.Clock,
    tintColor: Color.Yellow,
  },
} as { [key: string]: { source: Icon; tintColor: Color } };

// Statuses that need attention come first in the lists
export const statusOrder = ["down", "validating", "pending", "maintenance", "up", "paused"];

export const monitorTypes = [
  { value: "status", title: "Status", description: "Checks that the URL returns a 2XX status code" },
  { value: "expected_status_code", title: "Expected Status Code", description: "Checks for specific status codes" },
  { value: "keyword", title: "Keyword Present", description: "Checks that the page contains a keyword" },
  { value: "keyword_absence", title: "Keyword Absent", description: "Checks that the page doesn't contain a keyword" },
  { value: "ping", title: "Ping", description: "Pings the host" },
  { value: "tcp", title: "TCP Port", description: "Checks that a TCP port accepts connections" },
  { value: "udp", title: "UDP Port", description: "Checks the answer from a UDP port" },
  { value: "smtp", title: "SMTP Server", description: "Checks for an SMTP server" },
  { value: "pop", title: "POP3 Server", description: "Checks for a POP3 server" },
  { value: "imap", title: "IMAP Server", description: "Checks for an IMAP server" },
  { value: "dns", title: "DNS Server", description: "Checks that the DNS server answers a query" },
];

// Playwright monitors can't be added from Raycast, but they still show up in the list
export const monitorTypeTitles: { [key: string]: string } = {
  ...Object.fromEntries(monitorTypes.map(({ value, title }) => [value, title])),
  playwright: "Playwright",
};

// The values the API accepts, in seconds
export const checkFrequencies = [30, 45, 60, 120, 180, 300, 600, 900, 1800];

// HTTP monitors take their timeout in seconds
export const httpTimeouts = [2, 3, 5, 10, 15, 30, 45, 60, 90, 120, 180];

// Every other monitor takes its timeout in milliseconds
export const hostTimeouts = [500, 1000, 2000, 3000, 5000];

export const regions = [
  { value: "us", title: "US" },
  { value: "eu", title: "EU" },
  { value: "as", title: "Asia" },
  { value: "au", title: "Australia" },
];

export const dashboardUrl = "https://incidents.betterstack.com";

// Teams have their own API, on a different host from monitors and incidents. It only accepts a global API token.
export const teamsUrl = "https://betterstack.com/api/v3/teams";

// Incidents come at most 50 to a page
export const INCIDENTS_PAGE_SIZE = 50;
