import { getPreferenceValues } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { connectedDevice, getConnectionState, getContactBook, getPairedDevices, getSummary } from "./sefirah";

/** Paired phones, which one is connected right now, and unread/missed counts. */
export function usePhoneStatus(options: { silent?: boolean } = {}) {
  return useCachedPromise(
    async () => {
      const [devices, connection, book] = await Promise.all([
        getPairedDevices(),
        getConnectionState(),
        getContactBook(),
      ]);
      const { unreadWindowDays } = getPreferenceValues<Preferences>();
      const summary = await getSummary(book, Number(unreadWindowDays ?? "7"));
      return { devices, connection, summary, connected: connectedDevice(devices, connection) };
    },
    [],
    // Widgets can't show toasts, so they pass silent and render an empty state instead.
    options.silent ? { onError: () => {} } : undefined,
  );
}

export function useContactBook() {
  return useCachedPromise(getContactBook, []);
}
