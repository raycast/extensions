import { askForModel } from '../lib/ask';

type Input = {
  /** Office of the filing. EM is the European Union. */
  office: 'US' | 'EM' | 'GB' | 'TR' | 'DE' | 'JP' | 'CN' | 'KR' | 'CA' | 'AU' | 'BR' | 'CH' | 'IN';
  /** Number of Nice classes filed, from 1 to 45. */
  classes: number;
  /** Official fee on the invoice, without the attorney fee. */
  billed_official_fee: number;
  /** Attorney fee on the invoice. */
  professional_fee?: number;
  /** Other disbursements on the invoice. */
  disbursements?: number;
  /** Three-letter currency code of the invoice. The currency of the office if left out. */
  currency?: string;
  /** Tariff option of the filing, for example "base", "freeform" or "online". */
  tariff_option?: string;
  /** Invoice date as YYYY-MM-DD. */
  invoice_date?: string;
  /** Invoice number. Needs the user's API key, so leave it out unless the user wants it in the billing lines. */
  invoice_number?: string;
  /** Mark or title of the case. Needs the user's API key. */
  mark_or_title?: string;
  /** Reference of the foreign agent. Needs the user's API key. */
  agent_ref?: string;
  /** Reference of the client. Needs the user's API key. */
  client_ref?: string;
};

/**
 * Compares the official trademark fee on the invoice of a foreign associate with the official tariff and writes the
 * LEDES 1998B billing lines.
 */
export default function tool(input: Input) {
  return askForModel('ip_invoice_ledes_audit', input);
}
