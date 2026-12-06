import { LocalStorage, showToast, Toast } from "@raycast/api";
import { type StringKey, t } from "../i18n/strings";
import { type KeyValueStore, onDamagedData } from "./versioned";

onDamagedData((key, reason) => {
  void showToast({
    style: Toast.Style.Failure,
    title: t("storage.damaged.title"),
    message: t("storage.damaged.message", { key, reason: t(`storage.reason.${reason}` as StringKey) }),
  }).catch(() => undefined);
});

export const raycastStorage: KeyValueStore = {
  getItem: (key) => LocalStorage.getItem(key),
  setItem: (key, value) => LocalStorage.setItem(key, value),
  removeItem: (key) => LocalStorage.removeItem(key),
};
