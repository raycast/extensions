import { Color } from "@raycast/api";
import { BarterOffer } from "./api";
import { formatDuration } from "./format";

export const ERMAL = "Ermal";

export type OfferStatus = "active" | "upcoming" | "expired";

export const OFFER_STATUS: Record<OfferStatus, { text: string; color: Color }> = {
  active: { text: "Active", color: Color.Green },
  upcoming: { text: "Upcoming", color: Color.Yellow },
  expired: { text: "Expired", color: Color.SecondaryText },
};

export function offerStatus(offer: BarterOffer, now: number): OfferStatus {
  if (now < Date.parse(offer.offer_start)) return "upcoming";
  if (now >= Date.parse(offer.offer_end)) return "expired";
  return "active";
}

export function offerTiming(offer: BarterOffer, now: number): string {
  const status = offerStatus(offer, now);
  if (status === "expired") return "Expired";
  const target = status === "active" ? Date.parse(offer.offer_end) : Date.parse(offer.offer_start);
  const remaining = formatDuration(Math.max(1, Math.round((target - now) / 60000)));
  return status === "active" ? `Ends in ${remaining}` : `Starts in ${remaining}`;
}
