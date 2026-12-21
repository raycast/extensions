export type Endpoint = "person" | "place" | "country" | "occupation" | "era";

export type Occupation = {
  id: string;
  occupation: string;
  industry: string;
  domain: string;
  occupation_slug: string;
};

export type Person = {
  wd_id: string;
  wp_id: number;
  slug: string;
  name: string;
  occupation: string;
  prob_ratio: number;
  gender: "M" | "F" | null;
  twitter: string | null;
  alive: boolean;
  l: number | null;
  l_prev: number | null;
  hpi: number | null;
  hpi_prev: number | null;
  bplace_name: string | null;
  birthyear: number;
  deathyear: number;
  youtube: string | null;
  description: string | null;
  famous_for: string | null;
  id: number;
};

export type Place = {
  id: number;
  place: string;
  slug: string;
  country: string | null;
};

export type ErrorResponse = {
  hint?: string | null;
  details: string | null;
  code?: string;
  message: string;
};
