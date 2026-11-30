# Slashtype

[Slashtype](https://slashtype.founden.co/?utm_source=raycast) keeps your text snippets in one cloud library and types them on every Mac you use: type `/addr` in any app and it becomes your address. This extension brings that library into Raycast, and brings your Raycast snippets into it.

## Commands

- **Search Snippets**: search your library by keyword, name or text, then paste or copy a snippet.
- **Create Snippet**: add a snippet to your library. Every Mac you connected types it after its next sync.
- **Import Raycast Snippets**: run Raycast's own Export Snippets command, then choose the file it saved. Every snippet with a keyword comes into your library; a keyword your library already has is left as it is.

## Setup

1. Create your free library at [slashtype.founden.co](https://slashtype.founden.co/?utm_source=raycast).
2. On your library's [Raycast & Alfred page](https://slashtype.founden.co/app/keys?app=raycast&utm_source=raycast), choose **Make a Raycast key** and copy it. It is shown once.
3. Open any Slashtype command in Raycast and paste the key when it asks for it.

To type your snippets in every app, also install Slashtype on each Mac (once, in Terminal), then allow it under System Settings > Privacy & Security > Accessibility:

```
curl -fsSL https://slashtype.founden.co/install/raycast | sh
```

## Privacy

The key can read your snippets and add new ones. It cannot change or delete a snippet, and it works until you turn it off on your Raycast & Alfred page. Slashtype emails you whenever a key is made. The extension talks only to slashtype.founden.co, over HTTPS, and keeps the key in Raycast's preferences. How Slashtype protects your snippets: [slashtype.founden.co/security](https://slashtype.founden.co/security?utm_source=raycast).

A free library holds up to 20 snippets on one Mac. The Personal library has no snippet limit and types on up to five Macs.
