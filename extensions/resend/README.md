<p align="center">
  <img src="./assets/resend-extension_icon@dark.png" width="150" height="150" />
</p>

# <img src="./assets/resend-extension_icon@dark.png" width="20" height="20" /> Resend Raycast Extension

This is a Raycast extension for [Resend](https://resend.com/) - _Email for developers_. Use it to send and receive email, manage contacts and segments, inspect domains, and work with Resend developer resources without leaving Raycast.

## 🚀 Getting Started

1. **Install extension**: Click the `Install Extension` button in the top right of [this page](https://www.raycast.com/xmok/resend)

2. **Authenticate**: The first time you use the extension, you'll need to log in to link your Resend account:

   a. `Run` any command

   b. `Log In`

   c. `Enjoy`!

3. (OPTIONALLY) **Use your API Key**:

   a. `Sign in` to your Resend Dashboard at [this link](https://resend.com/login) OR `Create an account` at [this link](https://resend.com/signup)

   b. `Navigate` to [API Keys](https://resend.com/api-keys)

   c. `Create` API Key with **Permission** as "_Full access_""
   <img src="./assets/resend-create-api-key.png" alt="Create API Key" />

   d. `Copy` the once shown **API Key**
   <img src="./assets/resend-view-api-key.png" alt="View API Key" />

   e. `Enter` API Key in Preferences

## 🔧 Commands

This extension provides the following commands:

- Careers
  - Browse open positions at Resend
  - Filter positions by Americas or Europe, or show all positions
  - Choose Apply to Job from a position's action menu
  - Complete the form, select a local resume, review, and submit
- API Keys
  - View API Keys
  - Create API Key
- Contacts
  - Browse contacts by segment
  - Create and update contacts
  - Remove contacts from a segment
  - Permanently delete contacts from the account with a separate Delete Contact action
- Domains
  - View Domains
  - Add New Domain
- Emails
  - View Sent Emails
  - Send New Email
  - Create expiring share links from the list or email details
  - Cancel scheduled email from the list or email details
- Received Emails
  - Read inbound email
  - Open received attachments
- Inboxes
  - Browse inboxes and their unread counts
  - Filter threads by folder and search them
  - Read a thread, mark it read or unread, archive it, or move it to trash
  - Reply or reply all from Raycast

## 🧩 Widgets

- Unread Emails: the newest unread email across your inboxes. Set the Inboxes preference to a comma-separated list of inbox addresses or IDs to show only those, or leave it empty for all of them. Click an email to open its thread, or mark it as read from the card.
- Email Metrics: emails sent plus delivery, open, click, bounce, and complaint rates for the last 24 hours, 7 days, or 30 days.

## ✨ AI Tools

Mention `@resend` to work with Resend using natural language. In addition to sending and scheduling email, the extension can:

- Read sent and received email, create temporary share links, inspect attachments, reschedule delivery, and report delivery or engagement metrics
- Discover domains and DNS records, then verify a domain with confirmation
- Inspect templates, broadcasts, segments, topics, and webhooks
- Browse jobs with `list-positions`, inspect application questions with `retrieve-position`, and apply with `apply-to-position` using your own answers and a local resume, with confirmation
- Read, search, and reply to inbox threads, with confirmation before every reply
- Report account usage against plan limits
- Inspect, add, and remove suppressions, with confirmation
- Inspect automations and their runs, and cancel a running run with confirmation
- Debug failed API calls with request logs
- Create and manage contacts and API keys, with confirmation before sensitive or destructive actions

The tool coverage follows the resource model in Resend's [official MCP server](https://resend.com/docs/mcp-server#mcp-server-tools). Read-only tools discover IDs before actions, and the extension never sends, replies, reschedules, cancels, deletes, creates credentials, changes suppressions, or verifies a domain without showing a confirmation.

---

<br />
<img src="./assets/resend-wordmark-white.svg" />
