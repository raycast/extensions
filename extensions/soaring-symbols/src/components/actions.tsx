import { Action, Keyboard } from "@raycast/api";

// Opens an airline's or an alliance's page on soaringsymbols.org (airlinePageUrl, alliancePageUrl)
export function OpenOnSoaringSymbolsAction({ url }: { url: string }) {
  return (
    <Action.OpenInBrowser
      title="Open on Soaring Symbols"
      icon="extension-icon.png"
      url={url}
      shortcut={Keyboard.Shortcut.Common.Open}
    />
  );
}
