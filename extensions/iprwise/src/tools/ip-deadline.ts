import { askForModel } from "../lib/ask";

type Input = {
  /** Office code. TR is TÜRKPATENT in Türkiye, WIPO is the International Bureau in Geneva. */
  office: "USPTO" | "EPO" | "EUIPO" | "TR" | "WIPO" | "UKIPO" | "DPMA" | "JPO" | "CNIPA" | "KIPO" | "CIPO" | "IPAU";
  /**
   * Kind of period: paris_tm is trademark or design priority (6 months), paris_pt patent priority (12 months), pct the
   * PCT national or regional phase, madrid_ref_2 the reply to a Madrid provisional refusal, uspto_oa_3 the reply to a
   * USPTO office action (3 months), epo_r71_4 the reply to an EPO Rule 71(3) communication (4 months), tm_renewal_6 the
   * late renewal of a trademark (6 months), custom another number of months.
   */
  event: "paris_tm" | "paris_pt" | "pct" | "uspto_oa_3" | "epo_r71_4" | "madrid_ref_2" | "tm_renewal_6" | "custom";
  /**
   * First day of the period as YYYY-MM-DD: first filing date for priority, priority date for PCT, notification date for
   * a reply, expiry date for a late renewal. Ask the user for it, never fill it in yourself.
   */
  start_date: string;
  /** Number of months, from 1 to 240. Only for custom. */
  months?: number;
  /**
   * Only for madrid_ref_2: is start_date the WIPO notification date or the date printed on the refusal letter of the
   * office. Leave it out if the user has not said it. Both ways are then counted and the earlier day comes first.
   */
  start_date_type?: "wipo_notification" | "office_letter";
  /**
   * Only for madrid_ref_2: refusal raised by the office itself (ex_officio) or based on the opposition of a third party.
   * Leave it out if the user has not said it. The shorter periods are then shown too.
   */
  refusal_basis?: "ex_officio" | "opposition";
};

/**
 * Calculates the last day of a statutory period at one of 12 offices, moved past weekends and closure days, with the
 * rule and the source. The order of the days in the answer matters: the earliest possible day comes first.
 */
export default function tool(input: Input) {
  return askForModel("ip_deadline", input);
}
