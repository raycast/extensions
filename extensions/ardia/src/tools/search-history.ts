import { call } from "../lib";

/** Search Ardia browsing history. */
export default async function tool(input: {
  /** Search text */
  query: string;
  /** Max results (default 20) */
  limit?: number;
}) {
  const r = await call<{ items: { url: string; title: string; visits: number; lastVisit: number }[] }>(
    "history.search",
    {
      query: input.query,
      limit: input.limit ?? 20,
    },
  );
  return r.items.map((i) => ({ ...i, lastVisit: new Date(i.lastVisit).toISOString() }));
}
