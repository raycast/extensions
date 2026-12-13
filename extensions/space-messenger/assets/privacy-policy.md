# Privacy Policy

This policy covers Space Messenger, the Raycast extension for browsing Webex spaces, finding people, and reading and sending messages.

## Data the extension uses

- **Account and people.** The extension reads your account ID, name, and email to identify your account. It sends your directory searches to Webex and shows the names, email addresses, profile photos, presence, and other profile fields Webex makes available to you.
- **Spaces and messages.** The extension reads your spaces, their participants, and message history. When enabled in Raycast command preferences, its five-minute background refresh checks one message page in up to six direct spaces among your 50 most recently active spaces to suggest people you have messaged. The people search or compose command can also check recent direct messages while open. It sends message text and the recipient to Webex when you submit a message.
- **Sign-in.** Webex handles sign-in in your browser. The extension uses Raycast’s OAuth proxy to exchange authorization codes and refresh tokens. Raycast stores the OAuth tokens. Development builds can also store a personal access token in Raycast’s encrypted local storage when you provide one.

## Storage and sharing

Webex API requests go to Webex. Profile pictures are requested from the image URLs returned by Webex. The extension does not send usage analytics to its maintainers or use a maintainer-operated server.

The extension saves account details, space titles and IDs, direct contacts, avatar URLs, and message timestamps in Raycast’s encrypted local storage for your account. It uses this data to show results and suggestions when you reopen a command. Message text stays in memory. Profile views may write a photo to a private temporary file and remove it when the view closes normally.

## Clear your data

Open **Sign in to Webex** in Raycast and choose **Sign out** to remove the stored OAuth tokens and saved data. If you use the logout control in Raycast Settings, open any command from the extension afterward to clear the saved data. Development builds provide **Remove Developer Token** to delete that token and the saved data.

You can revoke the integration’s access from your Webex account. Signing out of the extension leaves messages you already sent in Webex.

## Contact

For questions about this policy, use the public [project issue tracker](https://github.com/MariooC14/space-messenger/issues). Keep personal details, message content, and credentials out of public reports.
