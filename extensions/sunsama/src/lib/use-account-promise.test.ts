import { expect, it, vi } from "vitest";

let session: string | undefined;
const useCachedPromise = vi.fn();
vi.mock("@raycast/utils", () => ({ useCachedPromise }));
vi.mock("./mcp", () => ({ shownSession: () => session }));

it("keeps a cache for each sign-in", async () => {
  const { useAccountPromise } = await import("./use-account-promise");
  const load = async (day: string) => day;
  for (session of ["first", "second"]) useAccountPromise(load, ["2027-01-02"]);
  expect(useCachedPromise.mock.calls.map(([, args]) => args)).toEqual([
    ["2027-01-02", "first"],
    ["2027-01-02", "second"],
  ]);
});
