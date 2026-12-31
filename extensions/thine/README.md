# Thine Search

Look up a conversation without leaving Raycast. **Search Conversations** finds meeting notes and summaries of in-person conversations in your Thine account.

## Setup

1. Record a conversation in Thine. [Any Thine account can connect](https://www.thine.com/mcp). Free lets you search the last 7 days of conversation summaries and meeting notes. Thine Intelligence and some older Lifetime plans include your full history.
2. Launch **Search Conversations** and choose **Connect Thine**. Sign in to the same account you use for recording and approve read access.
3. Browse recent conversations or type a topic. Use the dropdown to search meeting notes instead. Press Return to read a result or ⇧⌘C to copy an excerpt.

You can also choose **Explore Sample Conversations** before signing in. The examples are fictional and stay on your device.

Search matches summary or note text. It does not search the full audio transcript. Recently captured conversations may take time to appear. Check important details against the original recording.

## Examples

| Browse conversations | Read a summary | Find meeting notes |
| --- | --- | --- |
| ![Three fictional conversations](media/conversations.jpg) | ![Sample conversation summary](media/summary.jpg) | ![Sample meeting notes](media/meeting-notes.jpg) |

## Privacy

The extension sends your search terms to Thine's [read-only MCP service](https://www.thine.com/mcp) after you connect. Raycast manages the OAuth credentials. This extension keeps results in memory and marks copied text as confidential for Raycast Clipboard History. Other applications with clipboard access may still read it.

To disconnect, sign out of Thine in the extension preferences. [Privacy policy](https://www.thine.com/privacy-policy) · [Support](mailto:support@thine.com)

## License

The extension code and documentation in this repository are available under the [MIT License](LICENSE). Thine retains all rights to its name, logo and brand assets, including `assets/extension-icon.png`. This license excludes Thine’s backend and user data.
