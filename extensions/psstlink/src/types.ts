import type { ExpirationOption } from "./psstlink-api";

export type ShareLinkFormValues = {
  secret: string;
  expiration: ExpirationOption;
  passphrase?: string;
};
