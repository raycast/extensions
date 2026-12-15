# X/Twitter Video Downloader

Save original-resolution images, videos, and GIFs from X/Twitter posts.

- **Download Media** opens a form where you can paste a post URL. You can also pass the URL as a command argument.
- **Download Media from Clipboard** uses a copied post URL without opening a form.

Both commands use the same extension preferences:

| Preference        | Behavior                                                                                                                                                                                                                                                                                           |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Download Folder   | Defaults to `~/Downloads`.                                                                                                                                                                                                                                                                         |
| Media Types       | **Images and Videos** (default), **Images Only**, or **Videos Only**. GIFs are included with videos and saved as MP4.                                                                                                                                                                              |
| Multi-Media Posts | Saves all matching items by default. Turn it off to save only the first matching item.                                                                                                                                                                                                             |
| Filename Template | Defaults to `{username}_{tweetId}`. You can also use `{index}` (starting at 1) and `{date}` (UTC, `YYYY-MM-DD`). The extension appends the appropriate file extension and, for multiple items, adds an item number if the template does not include `{index}`. Existing files are not overwritten. |
