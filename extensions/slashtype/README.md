# Slashtype

[Slashtype](https://slashtype.co/?utm_source=raycast) keeps your text snippets in one cloud library and types them on every Mac and Windows PC you use: type `/addr` in any app and it becomes your address. This extension brings that library into Raycast on macOS and Windows, and brings your Raycast snippets into it.

## Check your export before you connect

Run **Export Snippets** in Raycast. [Check the JSON in your browser](https://slashtype.co/raycast-snippets?utm_source=raycast&utm_medium=store#check-snippets) to see which keywords repeat, which snippets need a keyword, and which placeholders will appear as plain text. You can try the example without an account or a file.

You can also open **Import Raycast Snippets**, press **⌘ K** (macOS) or **Ctrl + K** (Windows), and choose **Check Export in Browser**. Select the file in the browser to check it locally. The action opens the page without sending your file. Only submitting the import form in Raycast sends the file to your connected library.

### Two computers with different shortcuts

Run **Export Snippets** on each computer. In **Import Raycast Snippets**, press **⌘ K** (macOS) or **Ctrl + K** (Windows) and choose **Merge Two Exports in Browser** or [compare the two files here](https://slashtype.co/merge-snippets?utm_source=raycast&utm_medium=store&utm_campaign=two-macs). If the same keyword has different replies, choose one or give the second reply a new shortcut. Download the combined JSON for free, or review the selection in Slashtype to sync later edits. The comparison works before you connect and leaves both Raycast libraries unchanged.

## Commands

- **Search Snippets**: search your library by keyword, name or text, then paste or copy a snippet.
- **Create Snippet**: add a snippet to your library. Every Mac or Windows PC you connected types it after its next sync.
- **Import Raycast Snippets**: run Raycast's own Export Snippets command, then choose the file it saved. New, valid keywords are added up to your library limit. Existing snippets stay as they are.

## Setup

1. Open any Slashtype command in Raycast and press Return to **Connect in Browser**. Raycast shows a code and opens slashtype.co.
2. Make your free library there (or sign in), check that the page shows the same code, and choose **Connect Raycast**. The command goes on by itself. There is no key to copy.

Prefer a key? Make one on your library's [Raycast & Alfred page](https://slashtype.co/app/keys?app=raycast&utm_source=raycast) and paste it in the extension's preferences.

To type your snippets in every app, also install Slashtype on each Mac ([download for Mac](https://slashtype.co/download/Slashtype.dmg?utm_source=raycast), notarized by Apple) or Windows PC ([download for Windows](https://slashtype.co/windows?utm_source=raycast)). On macOS you can also run this once in Terminal, then allow Slashtype under System Settings > Privacy & Security > Accessibility:

```
curl -fsSL https://slashtype.co/install/raycast | sh
```

## Privacy

The key can read your snippets and add new ones. It cannot change or delete a snippet, and it works until you turn it off on your Raycast & Alfred page. Slashtype emails you whenever a key is made. The extension talks only to slashtype.co, over HTTPS, and keeps the key in Raycast's preferences, or in Raycast's own storage for this extension when you connect in the browser. How Slashtype protects your snippets: [slashtype.co/security](https://slashtype.co/security?utm_source=raycast).

A free library holds up to 20 snippets on one computer. The Personal library has no snippet limit and syncs across up to 5 computers ($39 once for life, or $24/year). The Team library shares one library across up to 25 team computers for one flat price ($240/year or $29/month).
