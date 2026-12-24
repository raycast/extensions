# Google Fonts

Search the full Google Fonts catalog from Raycast, then install a family, download its files, or copy the code to embed it on a website.

## Features

- **The whole catalog, kept current.** The extension reads the live catalog from fonts.google.com and caches it. New families show up without an extension update, and **Refresh Catalog** (⌘R) reports what was added or retired.
- **Search by family or designer.** Typing "fuenzalida" finds Instrument Sans, Raleway, and every other family Rodrigo Fuenzalida worked on.
- **Filter by category or style tag.** The tags are the ones fonts.google.com uses: Feeling (Calm, Loud, Vintage…), Sans Serif (Geometric, Grotesque…), Serif, Script, Appearance (Pixel, Stencil…), Seasonal, and more.
- **Install, then switch on and off** (macOS). Installed families live in `~/Library/Application Support/Google Fonts`, and the extension asks macOS to activate them there. Turning a family off and on again needs no download. **Manage Google Fonts** lists what's installed and its version, and can update or uninstall it. Or **download** every file and its license to a folder you choose.
- **What's New** shows the families Google added in the last 90 days.
- **About and License** for any family: Google's description, the designers' bios, and the full license text.
- **Embed it.** Copy a `<link>` tag, an `@import` rule, or a `font-family` declaration. Variable fonts embed their full axis ranges. **Choose Styles…** shows every weight and italic drawn in its own style, so you can pick exactly the ones to embed.

## Preferences

| Preference | Purpose |
| --- | --- |
| Download Folder | Where **Download Font Files** saves each family. Defaults to `~/Downloads`. |
| Debug Logging | Writes detailed logs to the console. |
| Strict Redaction | Also hides emails, URL queries, and fragments in those logs. Turn it on before you share them. |
| Google Fonts API Key | Optional. If fonts.google.com's catalog is unavailable, the extension falls back to the official [Developer API](https://developers.google.com/fonts/docs/developer_api), which needs a key. The fallback has no designer names. |

## Where the data comes from

- Families, designers, styles, axes, and popularity: `https://fonts.google.com/metadata/fonts`, the catalog fonts.google.com itself loads.
- Style tags: [`google/fonts` `tags/all/families.csv`](https://github.com/google/fonts/tree/main/tags).
- Previews: each family's name, drawn from its own letterforms. The extension requests only the glyphs in the name, converts them to a vector outline, and caches the result.
- Install and download: the same file list fonts.google.com uses for its download button.

## Notes

- Apps that are already open can keep showing a font you deactivated until you quit and reopen them. Most apps only read the font list when they launch.
- Families already in `~/Library/Fonts` are always on, because macOS activates everything in that folder. Use **Move into Library** in Manage Google Fonts to make one switchable.
- Fonts installed with Homebrew are labeled **Homebrew** and never moved. Homebrew can't uninstall a font whose files have moved. To switch one on and off here, uninstall its cask first, then install it from Search Fonts.

The first version started as a proof of concept from a chat in the Raycast Slack community.
