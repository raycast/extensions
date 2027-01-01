import { verifySessionThroughUnlock } from "~/context/session/session";
import { BiometricUnlockError, InvalidSessionTokenError, NotLoggedInError, VaultIsLockedError } from "~/utils/errors";

jest.mock("execa", () => ({ execa: jest.fn() }));

describe("verifySessionThroughUnlock", () => {
  it("restores the previous token on a recoverable biometric failure", async () => {
    const setSessionToken = jest.fn();
    const ok = await verifySessionThroughUnlock({
      bitwarden: { setSessionToken },
      getCurrentToken: () => "prev-token",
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
      getCurrentToken: () => "prev-token",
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
      getCurrentToken: () => "prev-token",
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
      getCurrentToken: () => "prev-token",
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
      getCurrentToken: () => "prev-token",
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
      getCurrentToken: () => "prev-token",
      getGeneration: () => generation,
      verify: () => {
        generation = 2;
        return Promise.resolve({ error: new BiometricUnlockError("cancelled") });
      },
    });

    expect(ok).toBe(false);
    expect(setSessionToken).not.toHaveBeenCalled();
  });

  it("returns false and denies commit when a late unlock resolves after lock or logout", async () => {
    let generation = 1;
    let shouldCommitResult: boolean | undefined;
    const setSessionToken = jest.fn();
    const ok = await verifySessionThroughUnlock({
      bitwarden: { setSessionToken },
      getCurrentToken: () => "prev-token",
      getGeneration: () => generation,
      verify: ({ shouldCommit }) => {
        generation = 2;
        shouldCommitResult = shouldCommit();
        return Promise.resolve({});
      },
    });

    expect(shouldCommitResult).toBe(false);
    expect(ok).toBe(false);
    expect(setSessionToken).not.toHaveBeenCalled();
  });

  it("reads the latest live token when verification starts after an overlapping rotation", async () => {
    let generation = 1;
    let currentToken: string | undefined = "old-token";
    const setSessionToken = jest.fn();

    // Overlapping reprompt A rotated the session before B began verifying.
    generation = 2;
    currentToken = "rotated-token";

    const ok = await verifySessionThroughUnlock({
      bitwarden: { setSessionToken },
      getCurrentToken: () => currentToken,
      getGeneration: () => generation,
      verify: () => Promise.resolve({ error: new BiometricUnlockError("cancelled") }),
    });

    expect(ok).toBe(false);
    expect(setSessionToken).toHaveBeenCalledWith("rotated-token");
    expect(setSessionToken).not.toHaveBeenCalledWith("old-token");
  });

  it("returns true without touching setSessionToken when verification succeeds", async () => {
    const setSessionToken = jest.fn();
    const ok = await verifySessionThroughUnlock({
      bitwarden: { setSessionToken },
      getCurrentToken: () => "prev-token",
      getGeneration: () => 1,
      verify: ({ shouldCommit }) => {
        expect(shouldCommit()).toBe(true);
        return Promise.resolve({});
      },
    });

    expect(ok).toBe(true);
    expect(setSessionToken).not.toHaveBeenCalled();
  });
});
