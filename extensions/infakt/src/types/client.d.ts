import { BusinessActivityKind, PaymentMethod } from "@/types/utils";

export interface ClientObject {
  id: number;
  company_name?: string | null;
  street?: string | null;
  street_number?: string | null;
  flat_number?: string | null;
  city?: string | null;
  country: string;
  postal_code?: string | null;
  nip?: string | null;
  phone_number?: string | null;
  same_forward_address?: boolean | null;
  web_site?: string | null;
  email?: string | null;
  note?: string | null;
  receiver?: string | null;
  mailing_company_name?: string | null;
  mailing_street?: string | null;
  mailing_city?: string | null;
  mailing_postal_code?: string | null;
  days_to_payment?: string | null;
  invoice_note?: string | null;
  payment_method?: PaymentMethod | "" | null;
  first_name?: string | null;
  last_name?: string | null;
  business_activity_kind?: BusinessActivityKind | null;
}

/** The names and the tax number are missing when the form hides them for this kind of client. */
export type ClientFormValues = {
  /** Empty for an older client without a kind. */
  business_activity_kind: string;
  company_name?: string;
  first_name?: string;
  last_name?: string;
  nip?: string;
  email: string;
  phone_number: string;
  street: string;
  street_number: string;
  flat_number: string;
  postal_code: string;
  city: string;
  country: string;
  days_to_payment: string;
  payment_method: string;
  invoice_note: string;
};

export type ClientPayload = {
  client: Partial<ClientFormValues>;
};
