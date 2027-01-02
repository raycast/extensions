// Minimal @raycast/api surface needed by the modules reachable from tui-control.
export const getPreferenceValues = () => ({});
export const showToast = async () => undefined;
export const showHUD = async () => undefined;
export const closeMainWindow = async () => undefined;
export const popToRoot = async () => undefined;
export const openExtensionPreferences = async () => undefined;
export const confirmAlert = async () => true;
export const launchCommand = async () => undefined;
export const environment = { supportPath: "/tmp" };
export const Cache = class {
  get() {
    return undefined;
  }
  set() {}
  remove() {}
  clear() {}
};
export const Clipboard = { copy: async () => undefined, paste: async () => undefined };
export const Icon = new Proxy({}, { get: (_, key) => String(key) });
export const Color = new Proxy({}, { get: (_, key) => String(key) });
export const Alert = { ActionStyle: { Destructive: "destructive" } };
export const LaunchType = { UserInitiated: "userInitiated", Background: "background" };
export default {};
