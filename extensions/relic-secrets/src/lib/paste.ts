import type { Application } from "@raycast/api";

export interface PasteActions {
  frontmostApp: () => Promise<Application>;
  load: () => Promise<string>;
  paste: (value: string) => Promise<void>;
  copy: (value: string) => Promise<void>;
}

/**
 * Loading a value can take a while, and a paste goes to whatever app is in front when it ends.
 * So the value is pasted only if that is still the app the person started from, and copied otherwise.
 */
export async function pasteOrCopy(actions: PasteActions): Promise<"pasted" | "copied"> {
  const appId = async () => {
    const app = await actions.frontmostApp().catch(() => undefined);
    return app?.bundleId ?? app?.path;
  };
  const before = await appId();
  const value = await actions.load();
  if (before && before === (await appId())) {
    await actions.paste(value);
    return "pasted";
  }
  await actions.copy(value);
  return "copied";
}
