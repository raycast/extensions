# Set up Stirling PDF

Choose where your PDF files are processed. You can switch at any time in the extension preferences, and both backends can be configured.

## Stirling Cloud

1. Choose **Stirling Cloud** as the backend.
2. In Stirling, open **Settings > Preferences > API Keys** (team members: **Settings > Developer > API Keys**) and create a key.
3. Paste it in **Stirling Cloud API Key**.

Files and passwords you enter are sent to Stirling, and each processed file uses credits.

## Self-hosted

1. Choose **Self-hosted** as the backend.
2. Enter your **Self-hosted Server URL**, for example `http://localhost:8080`.
3. If login is enabled on your server (the default), paste a key from **Settings > Preferences > API Keys** in **Self-hosted API Key**. Leave it empty if login is disabled.
