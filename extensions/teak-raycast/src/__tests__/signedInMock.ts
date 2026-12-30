import { mock } from "bun:test";

/**
 * A Raycast session that is already signed in, so a command test reaches the
 * API without driving the browser sign-in.
 */
export const mockSignedInTeak = (accessToken = "test-access-token") =>
  mock.module("../lib/oauth", () => ({
    TeakDiscoveryError: class TeakDiscoveryError extends Error {},
    TeakSignOutRequiredError: class TeakSignOutRequiredError extends Error {},
    authorizeTeak: () => Promise.resolve(accessToken),
    getStoredTeakAccessToken: () => Promise.resolve(accessToken),
    hasStoredTeakSession: () => Promise.resolve(true),
    reauthorizeTeak: () => Promise.resolve(accessToken),
    signOutTeak: () => Promise.resolve("disconnected"),
  }));
