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

  it("returns false when a lock or logout supersedes handleUnlock before completion", async () => {
    let generation = 1;
    let currentToken: string | undefined = "prev-token";
    const setSessionToken = jest.fn();
    const ok = await verifySessionThroughUnlock({
      bitwarden: { setSessionToken },
      getCurrentToken: () => currentToken,
      getGeneration: () => generation,
      verify: ({ shouldCommit }) => {
        expect(shouldCommit()).toBe(true);
        // handleUnlock commits rotated token, then a lock clears it before verify resolves.
        generation = 2;
        currentToken = "rotated-token";
        generation = 3;
        currentToken = undefined;
        return Promise.resolve({ result: "rotated-token" });
      },
    });

    expect(ok).toBe(false);
    expect(setSessionToken).not.toHaveBeenCalled();
  });

  it("returns true when handleUnlock commits the rotated token and advances generation", async () => {
    let generation = 1;
    let currentToken: string | undefined = "prev-token";
    const setSessionToken = jest.fn();
    const ok = await verifySessionThroughUnlock({
      bitwarden: { setSessionToken },
      getCurrentToken: () => currentToken,
      getGeneration: () => generation,
      verify: ({ shouldCommit }) => {
        expect(shouldCommit()).toBe(true);
        // Simulate handleUnlock advancing generation and updating currentTokenRef.
        generation = 2;
        currentToken = "rotated-token";
        expect(shouldCommit()).toBe(false);
        return Promise.resolve({ result: "rotated-token" });
      },
    });

    expect(ok).toBe(true);
    expect(setSessionToken).not.toHaveBeenCalled();
  });

  it("denies commit and skips token restore when standalone Lock/Logout cleared shared storage", async () => {
    let persistedActive = true;
    let canCommitResult: boolean | undefined;
    const setSessionToken = jest.fn();
    const ok = await verifySessionThroughUnlock({
      bitwarden: { setSessionToken },
      getCurrentToken: () => "prev-token",
      getGeneration: () => 1,
      isPersistedSessionActive: () => Promise.resolve(persistedActive),
      verify: async ({ canCommit }) => {
        // Standalone Lock/Logout clears LocalStorage without touching SessionProvider's ref.
        persistedActive = false;
        canCommitResult = await canCommit();
        return { error: new BiometricUnlockError("superseded") };
      },
    });

    expect(canCommitResult).toBe(false);
    expect(ok).toBe(false);
    expect(setSessionToken).not.toHaveBeenCalled();
  });
});
