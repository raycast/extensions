# 2FA Code Finder

View 2FA codes from iMessage and Email (Apple Mail or Gmail) in Raycast.

## Features

- Find 2FA codes in iMessage and Email messages
- Detect and open verification or sign-in links in emails directly
- Support for both Apple Mail and Gmail as email sources
- Configurable search window (minutes, hours, or days)
- Option to ignore already read messages
- Real-time code detection and updates

## Setup

### Basic Setup

1. Choose which messages to check in **Enabled Sources**. For email, select **Gmail** or **Apple Mail** in **Email Source**.
2. Choose **iMessage Only** to skip email checks. Raycast needs Full Disk Access to read Messages.

## Preferences

All preferences can be customized through `Raycast Settings > Extensions > 2FA Code Finder`

| Name | Description | Default Value | Required |
| --- | --- | --- | --- |
| `Enabled Sources` | Choose between iMessage, Email, or both | `imessage` | `false` |
| `Email Source` | Choose between Apple Mail or Gmail | `applemail` | `false` |
| `Gmail OAuth Client ID` | Client ID for Gmail authentication | - | Only if using Gmail |
| `Default View` | Default source to show when both are enabled | `all` | `false` |
| `Enable Verification Links` | Show verification and sign-in links | `true` | `false` |
| `Search unit for 2FA` | Time unit for searching messages (minutes/hours/days) | `minutes` | `false` |
| `Search amount for 2FA` | Number of units to look back for codes | `10` | `false` |
| `Ignore already read messages` | Skip messages that have been read | `false` | `false` |

### Using Gmail (Optional)

The extension supports Gmail as an alternative to Apple Mail. The main advantage of using Gmail is that it doesn't require the Apple Mail app to be running in the background.

To use Gmail:

1. Enable email in **Enabled Sources** and choose **Gmail** in **Email Source**.
2. Set up a Gmail OAuth client ID (see below). If you already use Gmail in this extension, keep your existing client ID and skip to step 4.
3. Paste the client ID once in **Gmail OAuth Client ID**.
4. Run **View 2FA Codes**. Choose **Add Gmail Account** if it appears. Otherwise, open **Manage Gmail Accounts** from the empty screen or the Actions menu (⌘ K), then choose **Add Gmail Account**. Google opens in your browser. Choose the address you want and approve read-only Gmail access.
5. Repeat **Add Gmail Account** for each additional inbox. Press Escape to return to your codes.

All connected inboxes are checked automatically. With multiple inboxes, each Gmail code or link shows which inbox received it. Type part of an address to filter the results.

To stop checking one inbox, select it in **Manage Gmail Accounts** and choose **Remove Gmail Account** from Actions. This clears its local login. To revoke access at Google, use [Google Account connections](https://myaccount.google.com/connections).

If a login expires, choose **Reconnect Gmail Account** for that address. Automatic updates never start sign-in. A connection error retries on its own.

**Google project settings.** Your Gmail address can be a regular consumer account. For several addresses, choose an **External** project under [Google Auth Platform → Audience](https://console.cloud.google.com/auth/audience). In **Testing**, list each address as a test user. Gmail access in that mode expires after seven days. **Personal** mode limits a project to its creator and cannot be converted to External. [Google explains these settings](https://support.google.com/cloud/answer/15549945?hl=en).

**What the command reads.** Each check lists up to 50 recent message IDs per inbox. The command downloads the contents of messages it hasn't checked yet, including some that contain no code. Matching results stay in memory until they leave the time window or the command unloads. Reopening the command may fetch those messages again. Gmail access is read-only.

**What the command saves.** Raycast stores account addresses and identifiers in local storage and credentials in its OAuth store. Code Finder doesn't write Gmail bodies or codes to disk. If you choose a copy action, the selected content goes to your clipboard.

#### How to get a Gmail OAuth Client ID

For now you need to create your own OAuth Client ID to be able to use this extension.
Getting a production enabled OAuth Client ID is complicated but is planned in the future.

⚠️ The following description can change over time. Make sure to obtain an `OAuth key` and not an `API key`!
You can search on Google or YouTube to get a better process description like e.g. [this blog post](https://stateful.com/blog/gmail-api-node-tutorial).

- Goto [Google Developers Console](https://console.developers.google.com)

  Make sure that you logged in with the Google Account which will be associated with your new OAuth key

- Create a project and named it e.g. `Raycast`

  This step take some seconds until the project is created.

- Enable the `Gmail API`

  1. Click [here](https://console.cloud.google.com/apis/library/gmail.googleapis.com)
  2. Press the `Enable` button

- Enable OAuth

  1. Click [here](https://console.cloud.google.com/apis/dashboard)
  2. Click on `OAuth consent screen` on the left side
  3. Check `External` and click `Create`
  4. In `App Name` type `Raycast`
  5. In `User Support Mail` type your own email address
  6. In `Developer Contact Info` type your own email address
  7. Press `Save and Continue`
  8. If the project is in Testing, add each Gmail address under `Test Users`.
  9. Click on `Credentials` on the left side
  10. Click on the `Create Credentials` on the top (blue text)
  11. Press `OAuth client ID`
  12. In `Application Type` choose `iOS`
  13. In `Name` type `Raycast`
  14. In `Bundle ID` type `com.raycast`
  15. Press `Create`
  16. Now copy and paste the shown Client ID into the Preferences of this extension

