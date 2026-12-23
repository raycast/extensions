# Connect Yandex Tracker

1. Open [Yandex OAuth](https://oauth.yandex.com/) and create an application for API access or debugging.
2. Add the **Write to tracker** (`tracker:write`) permission, then copy the ClientID.
3. Open `https://oauth.yandex.com/authorize?response_type=token&client_id=YOUR_CLIENT_ID` and copy the OAuth token.
4. Paste the token into **Yandex Tracker API Token**.
5. In Yandex Tracker, open **Administration → Organizations** and copy the organization ID.
6. Enter the queue key where issues should be created, for example `TODO`.
7. Optionally add a board ID if you want to assign issues to an active sprint.
