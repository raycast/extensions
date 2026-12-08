# url.space

Search, add and manage your [url.space](https://url.space) links from Raycast.

## Setup

To use this extension, you need a url.space account and an API token, which you can generate on the [settings page](https://my.url.space/settings). You will be asked for the token the first time you run any command from this extension. You can change it at any time with the Configure Extension action (`⌘⇧,` on macOS, `Ctrl+Shift+,` on Windows) or in Raycast Settings → Extensions → url.space.

## Preferences

- **API Token** (required): your url.space API token, created on the [settings page](https://my.url.space/settings).
- **Mark new links as favorite by default**: pre-selects Favorite in Add Link and applies it in Quick Add Link. Off by default.
- **Mark new links as for later by default**: pre-selects For Later in Add Link and applies it in Quick Add Link. Off by default.

## Commands

### Search Links

Search your links by title or URL. Use the same filters as the url.space dashboard:

- `is:favourite`, `is:for-later`
- `#tag`
- `collection:"Name"`

For example: `is:favourite collection:"Record Stores" #amsterdam wax`. You can also pass a query as an argument straight from the Raycast root search. From the list you can open or copy a link, add or remove it from favorites and for later, edit, delete, filter by its tags, and toggle the details panel with `⌘D` (`Ctrl+D` on Windows).

### Add Link

Open a form to add a link with a title, description, collection, tags, favorite and for later. The URL is prefilled from the active browser tab, or from the clipboard if it holds a URL. Title and description are filled in from the page. Prefilling from the active tab requires the [Raycast Browser Extension](https://www.raycast.com/browser-extension), which is available on macOS only. Without it, paste the URL yourself or copy it before running the command.

### Quick Add Link

Save the active browser tab instantly, without a form. The title and description are taken from the page. Reading the active tab requires the [Raycast Browser Extension](https://www.raycast.com/browser-extension), which is available on macOS only. Without it, for example on Windows, Quick Add Link saves the URL from your clipboard instead.

### Go to Dashboard

Open your [url.space dashboard](https://my.url.space) in the browser.
