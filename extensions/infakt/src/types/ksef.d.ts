export type KsefStatus = "pending" | "sent" | "success" | "error" | "rejected";

/** What inFakt knows about sending an invoice to KSeF. */
export type KsefDocument = {
  status?: KsefStatus | (string & {});
  ksef_number?: string | null;
  status_description?: string | null;
};
