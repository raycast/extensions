import { verifySessionThroughUnlock } from "~/context/session/session";
import { BiometricUnlockError, InvalidSessionTokenError, NotLoggedInError, VaultIsLockedError } from "~/utils/errors";

jest.mock("execa", () => ({ execa: jest.fn() }));

describe("verifySessionThroughUnlock", () => {
  it("restores the previous token on a recoverable biometric failure", async () => {
    const setSessionToken = jest.fn();
    const ok = await verifySessionThroughUnlock({
      bitwarden: { setSessionToken },
      previousToken: "prev-token",
      getGeneration: () => 1,
      verify: () => Promise.resolve({ error: new BiometricUnlockError("cancelled") }),
    });

    expect(ok).toBe(false);
    expect(setSessionToken).toHaveBeenCalledWith("prev-token");
  });

  it("restores the previous token when password verification throws a wrong-password error", async () => {
    const setSessionToken = jest.fn();
    const ok = await verifySessionThroughUnlock({
      bitwarden: { setSessionToken },
      previousToken: "prev-token",
      getGeneration: () => 1,
      verify: () => Promise.reject(new Error("Invalid master password")),
    });

    expect(ok).toBe(false);
    expect(setSessionToken).toHaveBeenCalledWith("prev-token");
  });

  it("does not restore the previous token on NotLoggedInError", async () => {
    const setSessionToken = jest.fn();
    const ok = await verifySessionThroughUnlock({
      bitwarden: { setSessionToken },
      previousToken: "prev-token",
      getGeneration: () => 1,
      verify: () => Promise.resolve({ error: new NotLoggedInError("Not logged in") }),
    });

    expect(ok).toBe(false);
    expect(setSessionToken).not.toHaveBeenCalled();
  });

  it("does not restore the previous token on InvalidSessionTokenError", async () => {
    const setSessionToken = jest.fn();
    const ok = await verifySessionThroughUnlock({
      bitwarden: { setSessionToken },
      previousToken: "prev-token",
      getGeneration: () => 1,
      verify: () => Promise.resolve({ error: new InvalidSessionTokenError() }),
    });

    expect(ok).toBe(false);
    expect(setSessionToken).not.toHaveBeenCalled();
  });

  it("does not restore the previous token on VaultIsLockedError", async () => {
    const setSessionToken = jest.fn();
    const ok = await verifySessionThroughUnlock({
      bitwarden: { setSessionToken },
      previousToken: "prev-token",
      getGeneration: () => 1,
      verify: () => Promise.reject(new VaultIsLockedError()),
    });

    expect(ok).toBe(false);
    expect(setSessionToken).not.toHaveBeenCalled();
  });

  it("does not restore the previous token when a logout, lock, or new unlock occurred mid-flight", async () => {
    let generation = 1;
    const setSessionToken = jest.fn();
    const ok = await verifySessionThroughUnlock({
      bitwarden: { setSessionToken },
      previousToken: "prev-token",
      getGeneration: () => generation,
      verify: () => {
        generation = 2;
        return Promise.resolve({ error: new BiometricUnlockError("cancelled") });
      },
    });

    expect(ok).toBe(false);
    expect(setSessionToken).not.toHaveBeenCalled();
  });

  it("returns true without touching setSessionToken when verification succeeds", async () => {
    const setSessionToken = jest.fn();
    const ok = await verifySessionThroughUnlock({
      bitwarden: { setSessionToken },
      previousToken: "prev-token",
      getGeneration: () => 1,
      verify: () => Promise.resolve({}),
    });

    expect(ok).toBe(true);
    expect(setSessionToken).not.toHaveBeenCalled();
  });
});
