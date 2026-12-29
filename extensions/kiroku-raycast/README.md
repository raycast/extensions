# Kiroku for Raycast

Save a memo to your Kiroku server from Raycast. The extension asks for a server URL and an API token in Raycast preferences, then provides the **Quick Memo** command.

## Configure

1. In Kiroku, open **Settings → Integrations → API Tokens & Webhooks**.
2. Create an API token with the `memos:write` scope and copy it.
3. In Raycast, open **Extensions → Kiroku → Preferences**.
4. Enter your Kiroku server URL and paste the token. For a local server, enter an address reachable from your Mac, such as `http://localhost:9951`.
5. Search for **Quick Memo**, write a memo, then choose **Save Memo**.

The token is configured as a password preference, and the memo is sent directly to your Kiroku server using its `/api/v1/memos` endpoint.

For development and Store submission, see [CONTRIBUTING.md](./CONTRIBUTING.md).
