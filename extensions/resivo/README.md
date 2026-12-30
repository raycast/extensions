# Resivo

Unlock the doors of your dormakaba resivo Business site (formerly exivo), switch them between normal and permanent open mode, and browse the access log of the last 3 days.

## Connect your resivo site

dormakaba has replaced exivo with resivo Business. Existing exivo sites were migrated, and the old exivo API credentials no longer work, so you need new ones:

1. Sign in to the resivo admin portal as an administrator and open **API**.
2. Click **Generate new credentials** and copy the **Client ID** and **Client Secret**.
3. Open one of the Resivo commands in Raycast and enter both values.

The extension finds your site on its own, because the credentials belong to one customer.

### Permissions

The API client needs permission to:

- read devices and unlock doors, for **Unlock Door**
- update devices, to switch a door between normal and permanent open mode
- read access logs, for **View Access Log**

**View Access Log** also needs the **Access Logs** extension enabled on your resivo site.

## API documentation

The extension uses the [resivo API](https://api-documentation.resivo.io) and signs in through its OAuth client credentials flow.
