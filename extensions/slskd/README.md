# slskd

Monitor and control a running [slskd](https://github.com/slskd/slskd) instance from Raycast.

## Commands

- **Transfer History**: chart of uploaded and downloaded data over time, the same view as the History panel in slskd's dashboard. It shows totals, share ratio, and distinct peers. Switch the time range with `⌘T` and the metric (size, count, speed, errors, error rate, upload queue wait, share ratio) with `⌘M`.
- **Show Transfers**: downloads and uploads with live progress. Cancel, retry failed downloads, remove finished transfers, or clear all completed ones.
- **Search Soulseek**: search the Soulseek network through slskd and queue a single file or a whole folder (`⌘D`).
- **Monitor Transfers**: menu bar item with the connection state, current download and upload speeds, active transfers, and the last 24 hours at a glance.

## Requirements

- slskd **0.26.0** or newer. The history charts and folder downloads use APIs added in that release.
- Raycast must be able to reach slskd's web interface, e.g. `http://localhost:5030` or your server's address.

## Setup

Open the extension preferences and set **slskd URL** to the address of your slskd web interface. If you configured a URL base (`web.url_base`), include it, e.g. `http://my-server:5030/slskd`.

Then fill in **Username** and **Password or API Key**. The setup screen asks for both. The extension works out whether you entered a password or an API key and remembers it until you change the preferences.

### Option 1: API key (recommended)

Add a key to your `slskd.yml` and restart slskd:

```yaml
web:
  authentication:
    api_keys:
      raycast:
        key: <a random string of 16 to 255 characters>
        role: readwrite
```

Paste the key into **Password or API Key**. **Username** isn't used with an API key, but Raycast requires a value, so enter anything, e.g. `slskd`.

The key needs the `readwrite` role (or `administrator`) so the extension can start searches, queue downloads, and cancel transfers. A `readonly` key is enough for the history chart and the menu bar. You can generate a key with `openssl rand -base64 48`.

### Option 2: Username and password

Enter your slskd web interface login. The extension signs in for a session token and renews it when it expires.

If slskd runs with authentication disabled (`--no-auth`), enter any username and password.
