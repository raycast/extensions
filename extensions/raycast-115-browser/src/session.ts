import { LocalStorage } from "@raycast/api";
import { createSessionStore } from "./session-store";
import { DriveError, webAccount } from "./drive";

export const sessionStore = createSessionStore({
  get: (key) => LocalStorage.getItem<string>(key),
  set: (key, value) => LocalStorage.setItem(key, value),
  remove: (key) => LocalStorage.removeItem(key),
});

export async function webSession(expectedUID?: string) {
  const session = await sessionStore.get();
  if (session?.method !== "cookie") {
    throw new DriveError("请先在 Browse 115 首页按 ⌘K，选择扫码登录（网页会话）。");
  }
  if (expectedUID && webAccount(session) !== expectedUID) throw new DriveError("115 账号已变更，请重新打开云下载。");
  return session;
}
