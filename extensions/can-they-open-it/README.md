# Can They Open It?

Check if a Google Drive link is public before you share it. Paste one link or a whole message with up to 20 links. You’ll see which Google Drive links open without signing in.

## How to check a link

1. Run **Check Shared Links** in Raycast.
2. Paste your link or message and press **⌘↵**. If your copied links are already on screen, press **Return** to check them.
3. Select a result to see what happened. Use **Open in Google Drive** to review the file’s **Share** settings.

If a message pastes as text without its hyperlinks, copy it and use **Paste Copied Message** (⌘⇧V). Choose **Try an Example** in Actions to see a sample result.

## What the results mean

- **Anyone Can Open** means the link opened while signed out of Google.
- **Sign-In Required** means the link led to Google’s sign-in page. People you’ve invited may already have access.
- **Needs Access** means Google showed a permissions message or Figma says the link is limited to your organization.
- **Set to Public** means Figma’s settings allow anyone with the link. Figma may still ask visitors to sign in or enter a password.
- **Published Link Available** means Notion supplied a public address. Choose **Open Public Link** to open it.
- **Couldn’t Check** means the app can’t confirm access. Select the result to see why.

## Connect Figma or Notion

Google Drive, Docs, Sheets, and Slides work without setup. Figma and Notion are optional.

- **Figma.** Generate a personal access token with the `file_metadata:read` scope. Enter it under **Figma Personal Access Token** in the extension’s settings. Use file links for these checks. For prototypes, check **Share** in Figma. [Figma setup guide](https://developers.figma.com/docs/rest-api/personal-access-tokens/)
- **Notion.** Create an internal connection with **Read content** and give it access to the pages you want to check. Enter its token under **Notion Integration Token** in the extension’s settings. The check looks for a published Notion Site address. For **Anyone on the web with link**, check **Share** in Notion. [Notion setup guide](https://developers.notion.com/guides/connections-and-tokens/internal-connections)

## Data handling

The message stays in Raycast. When you run a check, Google receives the link path and its resource key if present. For Figma and Notion, the extension sends the file or page ID and your token to that service’s API. Checks use read-only requests without browser cookies.

## Development

Run `npm ci` and `npm run dev`. Run `npm test`, `npm run lint`, and `npm run build` before submission.
