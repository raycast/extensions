import { inNrbOrder } from "../currency";
import { BankId, RateSheet } from "../types";
import { fetchLaxmi } from "./laxmi";
import { fetchNmb } from "./nmb";
import { fetchNrb } from "./nrb";

export interface Bank {
  id: BankId;
  name: string;
  website: string;
  /** Whether the Small Notes setting is honoured for this bank. When false, the below-50 rate is never used. */
  smallNotes: boolean;
  fetch: () => Promise<RateSheet>;
}

export const BANKS: Record<BankId, Bank> = {
  NRB: {
    id: "NRB",
    name: "Nepal Rastra Bank",
    website: "https://www.nrb.org.np/forex/",
    smallNotes: false,
    fetch: fetchNrb,
  },
  NMB: {
    id: "NMB",
    name: "NMB Bank Limited",
    website: "https://www.nmb.com.np/en/forex",
    smallNotes: true,
    fetch: fetchNmb,
  },
  LAXMI: {
    id: "LAXMI",
    name: "Laxmi Sunrise Bank",
    website: "https://www.laxmisunrise.com/rates/forex/",
    smallNotes: true,
    fetch: fetchLaxmi,
  },
};

export const BANK_IDS = Object.keys(BANKS) as BankId[];

export function isBankId(value: unknown): value is BankId {
  return typeof value === "string" && value in BANKS;
}

export function bankName(id: BankId): string {
  return BANKS[id].name;
}

/** Fetches rates from exactly the requested bank, in NRB currency order. Errors are prefixed with the bank name; there is no fallback. */
export async function fetchRateSheet(id: BankId): Promise<RateSheet> {
  const bank = BANKS[id];
  try {
    const sheet = await bank.fetch();
    return { ...sheet, rates: inNrbOrder(sheet.rates) };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`${bank.name}: ${reason}`, { cause: error });
  }
}
