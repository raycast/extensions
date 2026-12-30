# LinkOpen

[LinkOpen](https://linkopen.app) turns app links such as `obsidian://`, `slack://` and `vscode://` into https links that stay clickable in Slack, Notion, GitHub, email and anywhere else that only allows web links. Clicking the https link opens the app.

## Commands

- **Convert App Link**: type or paste an app link and copy its LinkOpen link. Choose whether the link opens the app right away or shows an **Open link** button first.
- **Convert App Link in Clipboard**: replaces the app link in your clipboard with its LinkOpen link.
- **Convert Selected App Link**: copies the LinkOpen link for the app link selected in any app. The text stays selected, so pasting replaces it.
- **Search App Link Formats**: shows how Slack, Obsidian, VS Code, Zoom and other apps write their links. Press Enter on one to start from its example.

There's nothing to set up. To convert without opening Raycast, give **Convert Selected App Link** or **Convert App Link in Clipboard** a hotkey in Raycast Settings → Extensions → LinkOpen.

## Privacy

Links are made on your device, and they're the same links linkopen.app makes. Your app links aren't sent anywhere until someone opens the finished link. **Search App Link Formats** downloads its list from `linkopen.app/schemes.json`; no other command uses the network.
