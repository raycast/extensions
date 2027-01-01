import type { Grade, Lookup } from "@dotquad/net";

/** The parts of Dotquad's answers this extension shows. Full shapes: https://dotquad.app/docs/ */

/** `relay` names a service such as iCloud Private Relay. @dotquad/net's types don't have it yet. */
export type Privacy = NonNullable<Lookup["privacy"]> & { relay?: string | null };

export interface Finding {
  id: string;
  level: "pass" | "warn" | "fail" | "info";
  title: string;
  detail: string;
  points: number;
}

export interface ReportSection {
  id: string;
  title: string;
  status: "ok" | "not_applicable" | "unavailable";
  grade: Grade | null;
  summary: string;
  findings: Finding[];
}

export interface Report {
  domain: string;
  grade: Grade | null;
  score: number | null;
  sections: ReportSection[];
  problems: number;
}

export interface DnsName {
  records: {
    A: { address: string }[];
    AAAA: { address: string }[];
    MX: { priority: number; exchange: string }[];
    NS: string[];
  };
}

export interface Whois {
  name: string | null;
  holder: { organization: string | null; country: string | null } | null;
  registrar: { name: string } | null;
  dates: { registered: string | null; expires: string | null };
  abuse_email: string | null;
  age?: { level: "danger" | "warning" | "good"; title: string; detail: string } | null;
}

/** "Is this link safe?" It never answers yes: no warning signs isn't a guarantee. */
export interface LinkCheck {
  url: string;
  /** Where it ends up. `status` is null when nothing answered. */
  final: { url: string; domain: string; status: number | null };
  redirects: { url: string; status: number }[];
  signals: {
    id: string;
    level: "danger" | "warning" | "info" | "good";
    title: string;
    detail: string;
  }[];
  verdict: "warning_signs" | "caution" | "no_warning_signs";
}
