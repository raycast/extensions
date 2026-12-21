// One stream, one watchlist and one page of backfill all share this cap.
export const MAX_FEEDS = 12;
export const livePricePlans =
  "Pyth Prices needs a Premium, Elite, Starter or Pro plan";
// A streaming plan with no free connection is polled too, and the router can't tell them apart.
export const streamingHint =
  "Upgrade to Elite to stream live, or reconnect if you have it";
