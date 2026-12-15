# Fupi

Shorten links with [Fupi](https://fupi.to) without leaving Raycast. Make a short link from whatever you are looking at, find and edit the links you have made, share them as QR codes, see who clicked, and set up your own short domain.

![Shorten Link](media/shorten-link.png)

## Getting started

Open any Fupi command. The first time, Raycast asks you to sign in to your Fupi account in the browser, then brings you back. No Fupi account yet? Make one free at [app.fupi.to](https://app.fupi.to).

### Free and paid plans

Everything here works on the free plan, including making short links right inside Raycast. Free accounts have Fupi's monthly allowance of new links, the same as in the web app.

Custom endings, changing a link's destination, custom domains and click statistics are part of the paid plan.

### Using an API key instead

On the paid plan you can skip signing in: make a key under **API keys** in the Fupi app (it starts with `lnk_live_`) and paste it into the extension's **API Key** setting in Raycast Settings, then Extensions, then Fupi. Clear the setting to go back to signing in.

To sign out or switch accounts, choose **Sign Out of Fupi** from the actions in Search Links or Manage Domains.

## Commands

| Command                   | What it does                                                                                                                                |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| **Shorten Link**          | A form for the destination, the domain, an optional ending and a private note. The short link is copied when it is made.                    |
| **Shorten Clipboard URL** | Shortens the address on the clipboard and copies the short link, with no window.                                                            |
| **Shorten Browser Tab**   | Shortens the page open in your browser and copies the short link, with no window. macOS only, since it needs the Raycast browser extension. |
| **Search Links**          | Finds your links by ending, destination or note, and lets you copy, edit, share or turn them off.                                           |
| **Manage Domains**        | Shows your short domains and walks you through adding your own.                                                                             |

### Shorten Link

- **Type it in one go.** After the command name, press Tab and type the address, then Tab again for an ending: `Shorten Link  https://example.com/spring  spring`.
- **Or let it fill itself in.** With no address typed, it uses the link in your selected text, then the clipboard, then the page open in your browser. The info icon next to Destination says which it used.
- **Ending** is the part after the slash, as in `fupi.to/spring`. Leave it blank for a random one.
- **Tags** are private labels, like `client: Acme`. Pick the workspace's tags, or type new ones separated by commas. Each domain starts with the tags you last used on it.
- **Note** is private, for finding the link later.
- After shortening, the toast offers **Open Link in Fupi** (⌘O) and **Search Links** (⌘L). If it fails, **Retry** (⌘R) sends the same values again.

### Search Links

![Search Links](media/search-links.png)

Search matches endings, destinations, notes and tags. To see only the links with one tag, pick it from the dropdown next to the search bar, or click a tag in the details panel.

Press Enter to copy the short link. Other actions:

| Action                                                 | Shortcut |
| ------------------------------------------------------ | -------- |
| Open the destination                                   | ⌘ Enter  |
| Open the link's page in Fupi                           | ⌘O       |
| Copy the destination                                   | ⇧⌘C      |
| Show the QR code (copy the image or show it in Finder) | ⇧⌘R      |
| Show click statistics for 7, 30, 90 or 365 days        | ⌘I       |
| Show or hide the details panel                         | ⌘D       |
| Edit the destination, ending, tags or note             | ⌘E       |
| Turn the link off or back on                           | ⇧⌘T      |
| Lock or unlock the link                                | ⇧⌘L      |
| Delete the link                                        | ⌃X       |
| Switch workspace (only if you are in more than one)    | ⇧⌘W      |

Turning a link off stops it forwarding but keeps it, with its clicks, so you can turn it back on. Deleting is permanent.

### Locked links

Lock a link that people already have, like a pay link on an invoice or a printed QR code, so it is not changed by accident. A lock shows next to it. Changing its destination, ending or status, or deleting it, then asks first. Its note and tags change freely. Locking is on every plan.

### Workspaces

If someone added you to their Fupi workspace, Search Links and Shorten Link say which workspace you are working in, and **Switch Workspace** (⇧⌘W) moves between yours and theirs. The choice is kept for your sign-in, so the widgets and Raycast AI use it too. An API key always works in its own workspace.

If you are a viewer in a workspace, you can search its links and see their stats and QR codes, but not make or change links there. Switch Workspace marks those workspaces **View Only**.

### Manage Domains

![Manage Domains](media/domain-detail.png)

Your plan's Fupi domains are always ready. To use your own, like `go.example.com`:

1. Choose **Add Custom Domain** (⌘N) and enter a subdomain you own. Bare domains such as `example.com` are not supported.
2. Copy the **CNAME** and **TXT** records from the actions and add them where you manage DNS for that domain.
3. Choose **Check Now** (⌘R). The domain shows **Active** once both records are found and its certificate is issued, which can take a few minutes. Fupi also checks every hour.
4. Optionally choose **Set Root Address** to send `go.example.com/`, with nothing after the slash, somewhere useful.

The new domain then appears in the Domain list of Shorten Link.

## Widgets

Fupi adds three widgets to the top of Raycast's Root Search. Add them from **Manage Widgets**, or from Fupi in Raycast Settings, then Extensions.

![The three Fupi widgets in Root Search](media/widgets.png)

| Widget           | What it shows                                                                                                                                                                                                        |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Recent Links** | Your newest links, or your most-clicked ones, with their clicks. Click a link to copy it. Choose **Newest** or **Most Clicked** in the widget's settings. Works on every plan.                                       |
| **Links Left**   | A ring with the Fupi icon and how many new links your plan has left this month. Hover it to see how many you have used and when the count resets. It turns orange when a fifth or less is left. Works on every plan. |
| **Link Clicks**  | A chart of daily clicks for each of your four most-clicked links, over 7, 30 or 90 days. Click a chart to open the link in Fupi. Paid plan.                                                                          |

Every widget also offers **Shorten Link** and **Search Links** from their actions (⌘K). If you are not signed in yet, the widget shows **Sign In to Fupi**; signing in there works for the whole extension. Recent Links refreshes every 30 minutes, and Links Left and Link Clicks every hour, while Raycast is closed, and all update whenever you open Raycast.

## Raycast AI

Mention `@fupi` in Raycast AI or AI Chat to work with your links in plain words:

- "@fupi shorten https://example.com/spring-sale"
- "@fupi how many clicks did fupi.to/spring get this week?"
- "@fupi find my links about the newsletter"
- "@fupi find my links tagged client: Acme"
- "@fupi turn off my spring link"

Raycast asks you to confirm before a link is changed or deleted. For a locked link, Raycast AI tells you it is locked and asks first.

## Tips

- Give **Shorten Clipboard URL** or **Shorten Browser Tab** a hotkey in Raycast Settings for one-keystroke shortening.
- **Shorten Browser Tab** needs the [Raycast browser extension](https://www.raycast.com/browser-extension).

## If something goes wrong

| Message                                               | What to do                                                                                                          |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Your Fupi sign-in has ended                           | Run the command again and sign in.                                                                                  |
| The API key is wrong or revoked                       | Make a new key in the Fupi app and paste it into the extension's settings, or clear the setting to sign in instead. |
| Fupi opens in your browser when you shorten           | Fupi asked for a quick human check. The address is filled in for you; press Create.                                 |
| That is part of the paid plan                         | Custom endings, changing a destination, custom domains and click statistics need a paid plan.                       |
| The monthly allowance of new links is used up         | Existing links keep working. New links are available again next month, or upgrade in the Fupi app.                  |
| The link is locked                                    | Someone locked it after the list loaded. Confirm to go ahead, or leave it.                                          |
| You are no longer a member of the workspace you chose | The extension has switched back to your own workspace. Try again.                                                   |
| You are a viewer in this workspace                    | You can read links there but not change them. Switch to your own workspace with ⇧⌘W.                                |
| That key is already used on this domain               | Choose a different ending, or pick another domain.                                                                  |
| The destination is not allowed                        | Fupi does not shorten IP addresses, private addresses, other link shorteners or sites flagged as unsafe.            |

## Privacy

Your sign-in, or your API key, is kept in Raycast's encrypted storage. Your links and account are only sent to Fupi: `app.fupi.to` and Fupi's sign-in service at `auth.fupi.to`. To show each link's website icon, Raycast also fetches the icon for the destination's domain from a favicon service. When it fills in an address from your selection, clipboard or browser tab, nothing is sent until you choose to shorten it.
