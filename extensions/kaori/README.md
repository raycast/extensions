# Kaori – Semantic Kaomoji Search

Open **Search Kaomoji**, describe the reaction you want, and press **Return** to paste it into the active app. Try `cat playing the piano` to find Keyboard Cat, even if you’ve forgotten the name.

Before you type, **Recently Added Memes** shows up to three named reactions from Kaori's latest catalog update. If there are no new entries in your result language, the list opens on the usual picks.

![Recently Added Memes showing Stonks and Is This a Pigeon above the curated list](media/recent-memes.png)

| Try either search | First match |
| --- | --- |
| `cat playing the piano` or `Keyboard Cat` | `♪ฅ(=^ω^=)ฅ🎹♫` |
| `smiling politely while screaming inside` or `겉으론 웃는데 속으론 빡침` | `(◡‿◡)💢` |
| `cat answering the phone` or `電話猫` | `☎️ฅ(=⊙ω⊙=)❓` |
| `tysm` or `ㄱㅅ` | `(づ｡•́ᴗ•̀｡)づ♡` |

Kaori searches a shared catalog in English, Korean, Japanese, Simplified Chinese, and Traditional Chinese. It needs an internet connection. No account or API key is required. If semantic search is unavailable, Kaori can match words in tags and captions.

## Shortcuts

| Shortcut | Action |
| --- | --- |
| Return | Paste the selected kaomoji. |
| ⌘C | Copy it to the clipboard. |
| ⌘I | Save the selected face and search to your local inbox. With no matches, save just the search. |
| ⇧⌘I | Add a face or a search with an optional note. |

![The Actions menu for a search for happy tears, with paste, copy, and inbox shortcuts](media/actions.png)

## Preferences and privacy

- **Result Language** controls the category, tags, and caption. Hover over a category to see its caption. In **Auto**, Kaori uses your query and your Mac’s locale to choose a language. Choose a specific language to keep it fixed across searches. You can search in any supported language.
- **API Base URL** defaults to [Kaori](https://kaori.byungi.dev). Searches send your text, result language preference, and device locale to this server as you type, after a short pause. The server can use Cloudflare Workers AI to match the meaning of your search. A server you host yourself must be recent enough to include the `/v1/raycast` route. Use a trusted server and avoid entering sensitive information. Requests include `DNT: 1`. Copying and pasting send no events.
- Kaori caches the opening list locally for up to one hour and search results for up to 24 hours. It skips caching when it detects sensitive text, the server requests `no-store`, or results come from the keyword fallback.
- **Local Inbox File** defaults to `~/.kaori/inbox.jsonl`. Set an absolute path or one starting with `~/` to change it. Each save appends a line of plain text JSON containing a timestamp, source, query, and any face or note you included. The extension keeps these entries on your Mac. You can edit or delete the file at any time.
