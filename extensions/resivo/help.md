# Connect your resivo site

dormakaba has replaced exivo with resivo Business. Existing exivo sites were migrated, and the old exivo API credentials no longer work.

1. Sign in to the resivo admin portal as an administrator and open **API**.
2. Click **Generate new credentials** and copy the **Client ID** and **Client Secret**.

The extension signs in through the OAuth client credentials flow of the [resivo API](https://api-documentation.resivo.io). It finds the site on its own, because the credentials belong to one customer. The API client needs permission to read devices and access logs, and to unlock doors. The access log also needs the Access Logs extension enabled on the site.
