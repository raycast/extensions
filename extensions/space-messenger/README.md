# Space Messenger

A Raycast extension for macOS and Windows that connects to Webex. Browse spaces, find people, and read or send messages from Raycast.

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

Browse Spaces shows the last saved first page for your current sign-in while Webex checks the connection. Raycast can show that page for up to 24 hours and refreshes it after one minute. It also saves joined spaces from every page it loads, so those spaces can match a title search after reopening the command. Use the search bar dropdown to show all spaces, direct conversations, or groups; this combines with the title filter. Use **Refresh Results** in the Actions menu to fetch the latest first page. While filtering, **Load More Spaces** is available from the Actions menu. **Send Message** is hidden for read-only spaces and for announcement spaces where you are not a moderator; a lock icon on the row explains why. [Webex Memberships API](https://developer.webex.com/messaging/docs/api/v1/memberships/list-memberships)

Find People searches saved direct contacts by name and email as you type, then combines them with Webex directory results. It saves people you message from the extension. A scheduled background refresh checks up to six direct spaces among the 50 most recently active spaces every five minutes; while the command is open, it also checks existing direct conversations for contacts you have messaged. The first time you open **Send Message**, a prompt offers to open Raycast's background refresh setting. You can also find **Background Refresh Settings** in the Actions menu. Background refresh is best-effort and can be enabled or disabled in Raycast's command preferences. Other directory results stay in memory for up to two minutes. Use **Refresh Results** in the Actions menu to run the current search against Webex again. Saved contacts and spaces are scoped to your Webex account in Raycast's encrypted storage. Message text and list avatars stay in memory.

Webex restricts directory name search for Consumer accounts. You can still search saved contacts by name or enter an exact email address. When there is no directory match for an email address, **Open Chat** opens it in the Webex app. [Webex People API](https://developer.webex.com/messaging/docs/api/v1/people/list-people)

Use **View Profile** on a person in Find People or on a direct space once the other participant has been identified. The profile shows the contact details and presence that Webex returns. Webex limits presence visibility by organization and status-sharing settings. Use **Refresh Profile** to check again. Raycast renders the profile photo from a temporary file that the extension removes when the profile closes. [Webex Get Person Details](https://developer.webex.com/messaging/docs/api/v1/people/get-person-details) · [Webex status sharing](https://help.webex.com/en-us/article/nkzs6wl)

Find People and direct chats in Browse Spaces show Webex profile photos when available. Browse Spaces also uses an image if a room response includes an `avatar` URL; otherwise, rows use a gray circle with the first letter of the name. The public Rooms API does not document a custom group-space image field or a way to set one. [Webex Rooms API](https://developer.webex.com/messaging/docs/api/v1/rooms)

Recent messages are cached for 30 seconds and older message pages for five minutes. Use **Reload Messages** to fetch fresh results.

## Permissions

Sign-in grants Space Messenger access to your Webex profile, directory, spaces, space members, and messages. Space Messenger sends messages when you submit a draft. [Webex integration scopes](https://developer.webex.com/create/docs/integration-scopes)

## Troubleshooting

- If Webex denies access, an administrator can check whether your organization permits the integration in Control Hub. [Control Hub integration access](https://help.webex.com/article/igy96e/Configure-User-Access-to-Integrations-in-Cisco-Webex-Control-Hub)
- To reconnect or switch accounts, open **Sign in to Webex**. **Sign out** clears the OAuth tokens stored by Raycast, along with saved contacts and spaces. If you log out from Raycast Settings, open any command from the extension to clear saved data. Manage the Webex grant from your Webex account. [Webex authorization management](https://developer.webex.com/admin/docs/api/v1/authorizations)
- The desktop actions require Webex to handle `webexteams:` links. If Webex reports an uncertain send, check the conversation before sending the draft again. [Webex desktop links](https://help.webex.com/article/n5yzg8y/add-links-for-cisco-webex-teams-meetings-or-spaces-with-webex-protocol)
