import type Stripe from "stripe";
import { formatAddress, humanize } from "@src/lib/mappers/shared";

/** The fields of a `Stripe.Account` the Connected Accounts view reads. Any `Stripe.Account` satisfies it. */
export type AccountSource = Pick<
  Stripe.Account,
  | "id"
  | "email"
  | "charges_enabled"
  | "payouts_enabled"
  | "type"
  | "capabilities"
  | "default_currency"
  | "country"
  | "created"
> & {
  individual?: Pick<Stripe.Person, "first_name" | "last_name" | "dob">;
  company?: Pick<Stripe.Account.Company, "name" | "address">;
};

/** "enabled": charges and payouts; "charges_only": charges but no payouts; "limited": no charges. */
export type AccountStatus = "enabled" | "charges_only" | "limited";

export type AccountViewModel = {
  id: string;
  name: string;
  subtitle?: string;
  status: AccountStatus;
  fullyEnabled: boolean;
  statusLabel: string;
  typeLabel: string;
  chargesLabel: string;
  payoutsLabel: string;
  /** Comma-separated capability names, omitted when there are none. */
  capabilities?: string;
  /** Section title for the individual or company block, omitted when the account has neither. */
  ownerTitle?: string;
  personName?: string;
  companyName?: string;
  email?: string;
  dateOfBirth?: string;
  address?: string;
  defaultCurrency?: string;
  country?: string;
  created?: number;
};

/** Date of birth as D/M/YYYY, or undefined when any part is missing. */
export const formatDateOfBirth = (dob: Stripe.Person.Dob | null | undefined): string | undefined => {
  if (!dob?.year || !dob.month || !dob.day) return undefined;
  return `${dob.day}/${dob.month}/${dob.year}`;
};

const getStatus = (account: AccountSource): AccountStatus => {
  if (account.charges_enabled && account.payouts_enabled) return "enabled";
  return account.charges_enabled ? "charges_only" : "limited";
};

export const toAccountViewModel = (account: AccountSource): AccountViewModel => {
  const { individual, company } = account;
  const status = getStatus(account);
  const fullName =
    individual?.first_name && individual.last_name ? `${individual.first_name} ${individual.last_name}` : undefined;
  const capabilities = Object.keys(account.capabilities ?? {});
  const name = fullName || company?.name || account.email || account.id;
  return {
    id: account.id,
    name,
    // The email, unless it is already the name; then the currency.
    subtitle: (account.email !== name && account.email) || account.default_currency?.toUpperCase() || undefined,
    status,
    fullyEnabled: status === "enabled",
    statusLabel: status === "enabled" ? "Fully Enabled" : "Limited",
    typeLabel: humanize(account.type || "standard"),
    chargesLabel: account.charges_enabled ? "Enabled" : "Disabled",
    payoutsLabel: account.payouts_enabled ? "Enabled" : "Disabled",
    capabilities: capabilities.length > 0 ? capabilities.join(", ") : undefined,
    ownerTitle: individual ? "Individual Details" : company ? "Company Details" : undefined,
    personName: individual?.first_name ? `${individual.first_name} ${individual.last_name ?? ""}`.trim() : undefined,
    companyName: company?.name || undefined,
    email: account.email || undefined,
    dateOfBirth: formatDateOfBirth(individual?.dob),
    address: formatAddress(company?.address) || undefined,
    defaultCurrency: account.default_currency?.toUpperCase() || undefined,
    country: account.country || undefined,
    created: account.created || undefined,
  };
};

export type AccountSection = { key: "enabled" | "limited"; title: string; accounts: AccountViewModel[] };

/** "Fully Enabled" then "Limited Access", each titled with its count; empty sections are dropped. */
export const groupAccounts = (accounts: AccountViewModel[]): AccountSection[] => {
  const enabled = accounts.filter((account) => account.fullyEnabled);
  const limited = accounts.filter((account) => !account.fullyEnabled);
  const sections: AccountSection[] = [
    { key: "enabled", title: `Fully Enabled (${enabled.length})`, accounts: enabled },
    { key: "limited", title: `Limited Access (${limited.length})`, accounts: limited },
  ];
  return sections.filter((section) => section.accounts.length > 0);
};
