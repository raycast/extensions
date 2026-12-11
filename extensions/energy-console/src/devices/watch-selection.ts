import { LocalStorage } from "@raycast/api";

function selectionKey(scope: string) {
  return "watched-device:" + scope;
}

export const readWatchedSerial = (scope: string) => LocalStorage.getItem<string>(selectionKey(scope));
export const clearWatchedSerial = (scope: string) => LocalStorage.removeItem(selectionKey(scope));
export const saveWatchedSerial = (scope: string, serial: string) => LocalStorage.setItem(selectionKey(scope), serial);
