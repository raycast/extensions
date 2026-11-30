# Space Messenger

A Raycast extension for macOS that connects to Webex. Browse spaces, find people, and read or send messages from Raycast.

## Get started

1. Open **Browse Spaces**, **Find People**, or **Send Message** in Raycast. You can also start from **Sign in to Webex**.
2. Choose **Sign in with Webex** and finish signing in in your browser. Raycast returns you to the command you opened.

- **Browse Spaces** lists direct and group conversations. Press Return to open the selected chat in the Webex desktop app, or ⌘ Return to read messages in Raycast.
- **Find People** searches by name or email where your account permits it. Use **View Profile** to see the details and presence Webex makes available.
- **Send Message** suggests contacts from recent chats and lets you search for other people. Press Return on a contact to compose a message.

Reading and sending messages in Raycast use the Webex account connected to Space Messenger. Organization settings may restrict access to the integration or directory.

**Desktop account limitation.** **Open Chat** and **Open in Webex** use the account signed in to the Webex desktop app. If Space Messenger and the desktop app use different accounts, the desktop app may open a different direct chat or be unable to access the selected space. [Webex desktop links](https://help.webex.com/article/n5yzg8y/add-links-for-cisco-webex-teams-meetings-or-spaces-with-webex-protocol)

## Privacy and support

Read the [Privacy Policy](https://github.com/MariooC14/space-messenger/blob/main/assets/privacy-policy.md) here or from the Actions menu in **Sign in to Webex**. Report bugs or request features in the [project issue tracker](https://github.com/MariooC14/space-messenger/issues). Use test data in screenshots and keep credentials and private conversation details out of reports.

## Cached results and avatars

Browse Spaces shows the last saved first page for your current sign-in while Webex checks the connection. Raycast can show that page for up to 24 hours and refreshes it after one minute. It also saves joined spaces from every page it loads, so those spaces can match a title search after reopening the command. Use **Refresh Results** in the Actions menu to fetch the latest first page. While filtering, **Load More Spaces** is available from the Actions menu.

Find People searches saved direct contacts by name and email as you type, then combines them with Webex directory results. It saves people you message from the extension and, while the command is open, checks recent messages in existing direct conversations for others you have messaged. Other directory results stay in memory for up to two minutes. Use **Refresh Results** in the Actions menu to run the current search against Webex again. Saved contacts and spaces are scoped to your Webex account in Raycast's encrypted storage. Message text and list avatars stay in memory.

Webex restricts directory name search for Consumer accounts. You can still search saved contacts by name or enter an exact email address. When there is no directory match for an email address, **Open Chat** opens it in the Webex app. [Webex People API](https://developer.webex.com/messaging/docs/api/v1/people/list-people)

Use **View Profile** on a person in Find People or on a direct space once the other participant has been identified. The profile shows the contact details and presence that Webex returns. Webex limits presence visibility by organization and status-sharing settings. Use **Refresh Profile** to check again. Raycast renders the profile photo from a temporary file that the extension removes when the profile closes. [Webex Get Person Details](https://developer.webex.com/messaging/docs/api/v1/people/get-person-details) · [Webex status sharing](https://help.webex.com/en-us/article/nkzs6wl)

Find People and direct chats in Browse Spaces show Webex profile photos when available. Group spaces and rows without a photo use a gray circle with the first letter of their name. The public Rooms API does not document a field for a custom group-space image. [Webex Rooms API](https://developer.webex.com/messaging/docs/api/v1/rooms)

Recent messages are cached for 30 seconds and older message pages for five minutes. Use **Reload Messages** to fetch fresh results.

## Develop locally

Install Raycast and Node.js 24 or newer, then run these commands from the project directory. [Download Raycast](https://www.raycast.com/)

```sh
npm ci
npm run dev
```

For local API testing, choose **Use Developer Token** in the Actions menu of **Sign in to Webex** and paste a token into Raycast's masked field. Developer tokens expire after 12 hours. Use **Replace Developer Token** or **Remove Developer Token** to manage the token in Raycast’s encrypted local storage. [Get a Webex developer token](https://developer.webex.com/messaging/docs/getting-your-personal-access-token) · [Raycast data storage](https://developers.raycast.com/information/security#data-storage)

### Configure browser sign-in

Maintainers configure one Webex Integration for the extension. Once configured, users choose **Sign in with Webex** and complete sign-in in their browser. The extension uses Raycast's hosted proxy for token exchange and refresh, and calls Webex directly for messaging. [Webex authentication](https://developer.webex.com/messaging/docs/authentication) · [Raycast OAuth](https://developers.raycast.com/api-reference/oauth)

1. Open **My Webex Apps** and choose **Create a New App → Create an Integration**. Enter a name, description, and icon. Register the proxy callback exactly as `https://oauth.raycast.com/redirect`. The proxy passes this callback to Webex and returns the browser to Raycast afterward. [Webex Integration registration](https://developer.webex.com/create/docs/integrations) · [Raycast proxy setup example](https://www.raycast.com/maujogue/42-api)
2. Enable the permissions below. Webex adds `spark:kms` to the Integration. The extension includes it in its authorization request.
3. Enter the Integration's client ID and secret in the Raycast PKCE proxy. Use `https://webexapis.com/v1/authorize` for authorization and `https://webexapis.com/v1/access_token` for token exchange. Leave the upstream refresh URL blank because Webex uses the same endpoint for both operations. Select **form** encoding. [Raycast PKCE proxy](https://oauth.raycast.com/)
4. In the development extension, open **Sign in to Webex** and choose **Copy Local OAuth Settings Path** from the Actions menu. Create the directory if needed and save the following JSON at that path. Fill in the Webex client ID and the **generated** Raycast URLs. Omit `refreshTokenUrl` if the proxy supplies one URL for both token operations. Keep the raw client secret in the registration and proxy setup.

   ```json
   {
     "clientId": "WEBEX_CLIENT_ID",
     "authorizeUrl": "GENERATED_RAYCAST_AUTHORIZE_URL",
     "tokenUrl": "GENERATED_RAYCAST_TOKEN_URL",
     "refreshTokenUrl": "GENERATED_RAYCAST_REFRESH_URL"
   }
   ```

5. Restart `npm run dev`, reopen **Sign in to Webex**, and choose **Sign in with Webex**. Successful browser sign-in replaces the developer token for this installation.

| Scope                    | Used for                                          |
| ------------------------ | ------------------------------------------------- |
| `spark:rooms_read`       | List the user's spaces                            |
| `spark:people_read`      | Identify the signed-in account and look up people |
| `spark:messages_read`    | Read messages in a space                          |
| `spark:messages_write`   | Send messages to a space or person                |
| `spark:memberships_read` | Identify the other person in a direct space       |
| `spark:kms`              | Access encrypted message content                  |

[Webex integration scopes](https://developer.webex.com/create/docs/integration-scopes)

Webex's message write scope also permits deletion. The extension uses it to send messages after the user submits the compose form. The Integration receives a separate grant for each user, limited to that user's Webex access and organization policy. [Webex integration scopes](https://developer.webex.com/create/docs/integration-scopes) · [Webex authentication](https://developer.webex.com/messaging/docs/authentication)

If you already configured an Integration, add `spark:memberships_read` and sign in again to grant the permission.

## Troubleshooting

- If Webex reports `redirect_uri_mismatch`, check that the Integration's registered redirects include `https://oauth.raycast.com/redirect` with no trailing slash or query string. Raycast uses `https://raycast.com/redirect?packageName=Extension` to return to the extension, and the proxy supplies its own callback to Webex. [Webex OAuth requirements](https://developer.webex.com/messaging/docs/authentication)
- If Webex denies access, check the registered scopes. For managed accounts, ask the organization's Webex admin to check the Integration's access in Control Hub. Directory and messaging permissions still apply after sign-in. [Control Hub integration access](https://help.webex.com/article/igy96e/Configure-User-Access-to-Integrations-in-Cisco-Webex-Control-Hub)
- To reconnect or switch accounts, open **Sign in to Webex**. **Sign out** clears the OAuth tokens stored by Raycast, along with saved contacts and spaces. If you log out from Raycast Settings, open any command from the extension to clear saved data. Manage the Webex grant from your Webex account. [Webex authorization management](https://developer.webex.com/admin/docs/api/v1/authorizations)
- The desktop actions require Webex to handle `webexteams:` links. If Webex reports an uncertain send, check the conversation before sending the draft again. [Webex desktop links](https://help.webex.com/article/n5yzg8y/add-links-for-cisco-webex-teams-meetings-or-spaces-with-webex-protocol)

## Release checks

`releaseConfig` in `src/oauth-config.ts` holds the release Integration's client ID and generated proxy URLs. Development builds use the local `oauth-config.json` when it exists and otherwise sign in through the release Integration.

Run `npm ci`, `npm run build`, and `npm run lint`. Verify the following with the production Integration on both a Cisco employee account and an external Webex account. If using `npm run dev`, move the local override aside and remove any developer token before signing in.

1. Open a command while signed out, review the privacy policy, and complete browser sign-in. Confirm the consent screen shows the production Integration and Raycast connects to the expected account. Check that access token expiry triggers a refresh without another sign-in while the refresh token is valid.
2. Load more spaces and older messages, open a chat in Webex, and send to a test contact and a test group. Check name and exact-email lookup and view a contact's profile. If name search is restricted, verify that the command explains the restriction. Check that denied and rate-limited requests surface errors, and that an uncertain send keeps the draft.
3. Reopen **Find People** and search for part of a saved contact’s name. Verify that the saved match appears while Webex searches, and that a previously loaded space can match a title search after reopening **Browse Spaces**.
4. With spaces and contacts cached, log out in Raycast Settings and reopen a command. It should ask you to sign in and show no cached results. Repeat with the extension’s **Sign out** action, then sign in with the other account and confirm that it only shows its own data.

Record a short screencast for the Raycast review showing sign-in, browsing a test space, and sending to a test contact. Keep account details and private conversations out of the recording. [Raycast submission template](https://github.com/raycast/extensions/blob/main/.github/pull_request_template.md)

After the release checks pass, use a clean clone of the reviewed commit and run `npm run publish` to open the submission pull request in `raycast/extensions`. [Raycast Store preparation](https://developers.raycast.com/basics/prepare-an-extension-for-store) · [Raycast publishing guide](https://developers.raycast.com/basics/publish-an-extension)
