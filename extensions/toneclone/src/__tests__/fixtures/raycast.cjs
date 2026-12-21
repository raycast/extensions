const state = {
  preferences: {},
  selected: "",
  pasted: [],
  copied: [],
  hud: [],
  errors: [],
  failures: [],
  toasts: [],
  opened: [],
  storage: new Map(),
  tokens: undefined,
  oauthRequests: 0,
  removedTokens: 0,
};
module.exports = {
  state,
  environment: { entryPointType: "command" },
  getPreferenceValues: () => state.preferences,
  getSelectedText: async () => state.selected,
  getFrontmostApplication: async () => state.app ?? { name: "TextEdit", path: "/Applications/TextEdit.app" },
  LocalStorage: {
    getItem: async (key) => state.storage.get(key),
    setItem: async (key, value) => {
      state.storage.set(key, value);
    },
    removeItem: async (key) => {
      state.storage.delete(key);
    },
  },
  OAuth: {
    RedirectMethod: { Web: "web" },
    PKCEClient: class {
      async getTokens() {
        return state.tokens;
      }
      async removeTokens() {
        state.tokens = undefined;
        state.removedTokens++;
      }
      async authorizationRequest() {
        state.oauthRequests++;
        throw new Error("Please authenticate with ToneClone");
      }
    },
  },
  Clipboard: {
    paste: async (text) => state.pasted.push(text),
    copy: async (text) => state.copied.push(text),
  },
  showHUD: async (text) => state.hud.push(text),
  open: async (target) => state.opened.push(target),
  showToast: async (options) => {
    state.toasts.push(options);
    return { hide: async () => {} };
  },
  Toast: { Style: { Animated: "animated", Success: "success", Failure: "failure" } },
  showFailureToast: async (error, options) => {
    state.failures.push(options);
    state.errors.push(error instanceof Error ? error.message : String(error));
  },
};
