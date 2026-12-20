// tests/rate-limit-hold.test.ts
import { describe, it, expect, beforeEach } from "vitest";
import { LocalStorage } from "@raycast/api";
import {
  RATE_LIMIT_STORAGE_KEY,
  releaseYouTubeHold,
  renewYouTubeReservation,
  reserveYouTubeDownload,
} from "../src/lib/rate-limit";

type Stored = { reservations?: { id: string; expiresAt: number }[]; settled?: string[]; guest: number[] };
const stored = async (): Promise<Stored> =>
  JSON.parse((await LocalStorage.getItem<string>(RATE_LIMIT_STORAGE_KEY)) ?? '{"guest":[]}') as Stored;

beforeEach(async () => {
  await LocalStorage.clear();
});

describe("releaseYouTubeHold", () => {
  it("stops renewing a reservation without settling or counting it", async () => {
    const check = await reserveYouTubeDownload({ url: "https://www.youtube.com/watch?v=a" });
    expect(check.allowed).toBe(true);
    const id = check.reservationId!;
    expect(id).toBeDefined();
    const later = Date.now() + 60_000;
    await renewYouTubeReservation(id, later);
    const renewed = (await stored()).reservations!.find((r) => r.id === id)!.expiresAt;

    releaseYouTubeHold(id);
    // A renewal after the release changes nothing: this process no longer holds it.
    await renewYouTubeReservation(id, later + 60_000);
    const state = await stored();
    expect(state.reservations!.find((r) => r.id === id)!.expiresAt).toBe(renewed);
    // Not settled and nothing counted: the job's end counts it.
    expect(state.settled ?? []).not.toContain(id);
    expect(state.guest).toEqual([]);
    // Nothing to let go of is no error.
    releaseYouTubeHold(undefined);
    releaseYouTubeHold("unknown");
  });
});
