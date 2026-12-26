/** A scan is a file that still waits for its data. The kinds of evidence are documents inFakt makes by itself. */
export type CostKind =
  "document_scan" | "cost" | "internal_evidence" | "work_fund_evidence" | "health_fee_evidence" | (string & {});

export type CostStatus = {
  symbol: string;
  /** In Polish. */
  name: string;
  group: "cost_accounting" | "payment" | (string & {});
};

export type CostNote = {
  content: string;
  created_at?: string | null;
};

export type CostAttachment = {
  file_name?: string | null;
  /** Expires after a few minutes. */
  file_url: string;
};

/** A cost as the list returns it. Amounts are in grosze. A scan has only a number, which is the name of its file. */
export type CostObject = {
  uuid: string;
  kind: CostKind;
  number: string | null;
  seller_name: string | null;
  seller_tax_code?: string | null;
  seller_bank_account?: string | null;
  description: string | null;
  category: string | null;
  net_price: number | null;
  tax_price: number | null;
  gross_price: number | null;
  currency: string | null;
  issue_date: string | null;
  received_date: string | null;
  due_date: string | null;
  accounted_at: string | null;
  added_by: string | null;
  statuses: CostStatus[];
};

/** What only the details of a single cost have. */
export type CostDetails = CostObject & {
  notes?: CostNote[] | null;
  attachments?: CostAttachment[] | null;
};
