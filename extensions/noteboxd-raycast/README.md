# Noteboxd for Raycast

Search the Noteboxd fragrance catalog, manage your Cabinet & Wishlist, add bottles to Collections, and log Wearing Today or from your macOS menu bar.

You need a free Noteboxd account to use this extension. Noteboxd is free to use: free accounts get an unlimited Cabinet, Wishlist, and reviews, and up to 5 collections. Noteboxd Pro ($9/month or $79/year) removes the collections limit and adds AI recommendations, full taste analytics, and export. See [noteboxd.com/pro](https://www.noteboxd.com/pro).

## Authentication
1. **Recommended (OAuth 2.1 PKCE)**: Run any command (`Search Fragrances`, `My Cabinet & Wishlist`, `Log Wearing Today`) — Raycast opens Noteboxd in your browser to approve `noteboxd-raycast-extension` and returns you to Raycast.
2. **Optional API Key Fallback**: Paste a personal `nb_live_...` API key from Noteboxd Account Settings into the extension preferences in Raycast.

## Commands
- **Search Fragrances**: Live catalog search with community rating (`★ X/10`), top notes, accords, and one-key saving (`Current` / `Tried` / `Finished` / `Wishlist` / `Wear Today`).
- **Log Wearing Today**: Quick-pick from your Cabinet bottles or catalog search with an optional wear note.
- **My Cabinet & Wishlist**: Filter by `Current`, `Tried`, `Finished`, or `Wishlist`, log a wear, switch status, or remove.
- **Quick Save Fragrance**: Search and add directly to Cabinet, Wishlist, or any Collection (including creating new collections).
- **Wearing Today (Menu Bar, macOS only)**: Displays today's Scent of the Day and quick Cabinet picks right in your macOS menu bar.

## Raycast AI
Mention Noteboxd in Raycast AI Chat or Quick AI (Raycast Pro) and ask things like:
- "@Noteboxd What am I wearing today?"
- "@Noteboxd Find a vanilla fragrance"
- "@Noteboxd What is in my wishlist?"
- "@Noteboxd Log Aventus as wearing today" (asks you to confirm)
- "@Noteboxd Save Aventus to my wishlist" (asks you to confirm)
