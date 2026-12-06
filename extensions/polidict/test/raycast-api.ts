import { vi } from "vitest";

export const getPreferenceValues = () => ({});
export const open = vi.fn();
export const showToast = vi.fn(async (options: object) => ({ ...options }));
export const Toast = { Style: { Failure: "failure", Animated: "animated" } };
export const OAuth = {
  RedirectMethod: { AppURI: "app-uri" },
  PKCEClient: class {
    setTokens = vi.fn();
    getTokens = vi.fn();
    removeTokens = vi.fn();
  },
};
