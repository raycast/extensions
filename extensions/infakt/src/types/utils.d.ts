import { currencies, locales, paymentMethods, printTypes } from "@/utils";

export type PaymentMethod = (typeof paymentMethods)[number]["value"];

export type PrintType = (typeof printTypes)[number]["value"];

export type Locale = (typeof locales)[number]["value"];

export type BusinessActivityKind = "private_person" | "self_employed" | "other_business";

export type SaleType = "service" | "merchandise";

export type InvoiceDateKind = "sale_date" | "service_date" | "cargo_date" | "continuous_date_end_on";

export type VatExchangeDateKind = "vat" | "pit";

export type FlatRateTaxSymbol = "2" | "3" | "5.5" | "8.5" | "17" | "20";

type Currency = (typeof currencies)[number]["value"];

export type Metainfo = {
  count: number;
  total_count: number;
  next: string;
  previous: string;
};

export type ApiPaginatedResponse<T> = {
  metainfo: Metainfo;
  entities: T;
};
