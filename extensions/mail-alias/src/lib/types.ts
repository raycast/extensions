export interface CliErrorDetail {
  code: string;
  message: string;
  next: string;
}

export interface CliEnvelope<T> {
  ok: boolean;
  data: T | null;
  error: CliErrorDetail | null;
  warnings: string[];
}

export interface LastActivity {
  at: string;
  action: string;
  person: string;
}

export interface Alias {
  address: string;
  on: boolean;
  forwards_to: string[];
  note: string;
  display_name: string;
  created_at: string | null;
  forwarded: number;
  blocked: number;
  replied: number;
  last_activity: LastActivity | null;
}

export interface AliasList {
  aliases: Alias[];
  complete: boolean;
}

export interface Account {
  email: string;
  plan: string;
  alias_limit: number | null;
}

export interface Domain {
  domain: string;
  mx_verified: boolean;
  catch_all: boolean;
  catch_all_forwards_to: string[];
  aliases: number;
}

export interface Mailbox {
  address: string;
  default: boolean;
  verified: boolean;
  aliases: number;
  aliases_on: number;
}

export interface Overview {
  server: string;
  account: Account;
  aliases_total: number;
  aliases_on: number;
  aliases_off: number;
  domains: Domain[];
  mailboxes: Mailbox[];
  other_domains: Array<{ domain: string; aliases: number }>;
  complete: boolean;
}

export interface FieldChange {
  field: string;
  from: unknown;
  to: unknown;
}

export interface AliasChange {
  dry_run: boolean;
  changed: boolean;
  alias: Alias;
  fields: FieldChange[];
}

export interface WriteToResult {
  dry_run: boolean;
  created: boolean;
  alias: string;
  alias_on: boolean;
  person: string;
  write_to: string;
  write_to_with_name: string;
  send_from: string[];
}
