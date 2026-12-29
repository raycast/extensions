# Flyn

Shorten URLs, search your [Flyn](https://www.flyn.to) short links and check their clicks without leaving Raycast.

## Commands

- **Shorten URL**: shortens a URL and copies the short link. It takes the URL from the argument you type (a bare address such as `example.com/page` works there), otherwise from the selected text or the clipboard (these need a full `http://` or `https://` URL), or the active browser tab (reading the tab needs the [Raycast browser extension](https://www.raycast.com/browser-extension)). An optional second argument sets a custom back-half.
- **Search Links**: searches your links by back-half, destination or title, newest first. Copy a short link, open its destination, show and copy its QR code, or open it in the Flyn dashboard.
- **Link Analytics**: lists your links with the most clicked first, with human clicks, QR scans and filtered bot clicks for each one, plus a breakdown of recent clicks.

## Sign in

You can connect in one of two ways:

1. **Sign in with Flyn (every plan, Free included).** Leave the API Key preference empty. The first command you run opens a Flyn sign-in page in your browser. Approve access and you are back in Raycast. You can disconnect at any time in Flyn under Settings, Connected Apps. Sign out only removes the sign-in from this Mac; to revoke access, disconnect Flyn for Raycast in Settings, Connected Apps.
2. **API key (Pro, Lifetime and Team).** Create a key at [flyn.to/settings?tab=api](https://www.flyn.to/settings?tab=api) and paste it into the API Key preference. When a key is set, it is used instead of the browser sign-in.

## What your plan includes

The extension uses Flyn's public API, so your [plan](https://www.flyn.to/pricing)'s rules apply as they do everywhere else:

- Free accounts can create 25 links per month. Click analytics on Free cover the last 30 days, without country, device, browser, operating system or referrer detail.
- Pro, Lifetime and Team accounts have no monthly link cap and get full click detail.
- QR codes are PNG images in Flyn's default colors, available on every plan.

## Privacy

The extension talks only to `https://www.flyn.to`. (During the browser sign-in, Flyn hands you back to Raycast through Raycast's own `raycast.com/redirect` page.) It sends the URL you shorten, your search text and your credentials, nothing else. The API key is kept in Raycast's encrypted preferences and sign-in tokens in Raycast's secure OAuth storage. QR code images you open are saved in the extension's support folder on your Mac. The extension collects no analytics.
