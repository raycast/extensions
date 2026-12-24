# Jamf Pro Lookup

A read-only Raycast extension for Jamf Pro. Search for a Mac, iPhone, iPad, user, group, policy or configuration profile, read what you need in Raycast, and press `⌘↵` to open the record in the Jamf Pro console when you need to change something.

The extension never changes anything in Jamf Pro. It sends no MDM commands, runs no policies, and can't lock or wipe a device. Those actions stay in the console.

## Security model

- **GET requests only.** The single exception is the OAuth client-credentials token request. Every request goes through one function, which refuses any other method at runtime. Before `dev`, `build`, `lint` and `publish`, `npm run guard` checks the source with the TypeScript parser. It fails if `fetch` is called anywhere but that one function, on a request method other than GET (apart from the one token POST), on any import not on a short per-package list, and on exec, AppleScript, `eval`-style and computed-key tricks. It's a tripwire against accidental write calls, not a guarantee against deliberate workarounds; the hard limit is giving the API role read privileges only.
- **Credentials stay with your tenant.** The client ID and secret live in Raycast's encrypted preferences. The Jamf Pro URL must use https (plain http is accepted only for localhost while developing) and can't contain a login, query or fragment, redirects are refused, and the cached access token is reused only for the same URL and client ID, so changing either fetches a new one.
- **No secrets are fetched or shown.** FileVault recovery keys, recovery lock passwords, LAPS passwords and the Mac lock PIN are never requested: requests to those endpoints are refused at runtime and fail the guard. Disk encryption is shown as status only (enabled, escrow valid). As a backstop, `scrubSecrets()` drops response fields whose names look like a key, password, passcode, token or secret, unless the name ends in a status word such as Status, Present or Enabled. Configuration profile payloads are stripped for the same reason, since they can embed Wi-Fi or VPN passwords.
- **Tokens stay out of logs.** The token, client secret and Authorization header are never logged.
- **Minimal personal data.** Every search result, list, lookup table and detail view is reduced to the fields it displays before it's cached. Local accounts, IP and MAC addresses, IMEI and ICCID, purchasing data, lost-mode details, scope limitations and the admin who issued an MDM command are dropped, and from user records only the username and real name are kept. Script parameters and profile payloads never reach the UI or the cache.
- **What's stored on your Mac.** Those reduced records are kept in Raycast's cache, separately for each Jamf Pro URL, so they load instantly next time. The cache is files on disk; only Raycast's local storage is documented as encrypted. Entries for a URL you no longer use stay until Raycast clears them. Local storage holds the access token (until it's replaced) and your recently viewed devices per URL: name, model, serial number, UDID, assigned user, site, OS version, managed status and last check-in.
- **Extension attribute values are shown as-is.** If your tenant stores a secret in an extension attribute, the extension displays it. Keep secrets in LAPS or a secrets manager, not in extension attributes.
- **No AI tools.** The extension registers no Raycast AI tools.

The header comment in [`src/lib/jamf.ts`](src/lib/jamf.ts) lists the same rules next to the code that enforces them.

## Setup

Requires Jamf Pro 10.49 or later.

### 1. Create a read-only API role

In Jamf Pro, go to **Settings → System → API roles and clients → API Roles** and create a role with these privileges:

| Privilege | Needed for |
| --- | --- |
| Read Computers | Search Computers, Search Users, Jamf Server Info |
| Read Computer Extension Attributes | Extension attributes in computer details |
| Read Smart Computer Groups, Read Static Computer Groups | Browse Computer Groups |
| Read Mobile Devices | Search Mobile Devices, Search Users |
| Read Smart Mobile Device Groups, Read Static Mobile Device Groups | Browse Mobile Device Groups |
| Read Policies | Search Policies |
| Read macOS Configuration Profiles | Search Configuration Profiles |
| Read Users | Search Users |
| Read Buildings, Read Departments, Read Sites | Location search and the Site filter |
| Read Activation Code | Organization name in Jamf Server Info |

Don't grant **View Disk Encryption Recovery Key**, **View Local Admin Password** or any create, update, delete or send-command privilege. The extension doesn't need them, and a role without them keeps the credentials harmless if they leak. Privilege names vary slightly between Jamf Pro versions.

### 2. Create an API client

Under **API Clients**, create a client bound to the role, enable it, and generate a client secret. Note the client ID and secret.

### 3. Configure the extension

Raycast asks for these on first launch and stores the client ID and secret in its encrypted preferences:

| Preference | Example |
| --- | --- |
| Jamf Pro URL | `https://your-tenant.jamfcloud.com` |
| API Client ID | from step 2 |
| API Client Secret | from step 2 |
| Hide Name Prefix (optional) | `corp-` |

Hide Name Prefix removes a shared prefix from device names in list rows so the part that tells devices apart stays visible. Full names still show in the detail view and are still searchable.

### 4. Check the connection

Run **Jamf Server Info**. If it shows your Jamf Pro version and device counts, the URL, credentials and role are working. If a command later reports a 403, the role is missing the privilege listed for that command above.

## Commands

| Command | What it does |
| --- | --- |
| Search Computers | Search by name, serial number, asset tag, username, real name, building, department or room, and filter by site. With an empty search box it shows recently viewed Macs. The detail view opens with a health summary, the MDM command queue (pending and failed) and extension attributes, with hardware, OS, security and location in the sidebar. |
| Search Mobile Devices | Search iPhones, iPads and Apple TVs by name, serial number, asset tag, UDID or username. Details include storage, battery, location and security (Activation Lock, passcode compliance, Data Protection, lost mode). |
| Search Users | Find a Jamf user and list the computers and mobile devices assigned to them. |
| Browse Computer Groups | Smart and static computer groups with member counts. Open a group to see its members and their assigned users. |
| Browse Mobile Device Groups | Smart and static mobile device groups with member counts. Open a group to see its members. |
| Search Policies | Triggers, frequency, scope, packages and scripts. Open a scoped group to see its members. |
| Search Configuration Profiles | Level, distribution method and scope. Profile payloads are removed as soon as they arrive and are never shown or cached. |
| Jamf Server Info | Jamf Pro version, organization, managed and unmanaged computers, mobile devices, catalog size (policies, profiles, groups, users) and enabled features. |

Every device row and detail view has **Open in Jamf Pro** (`⌘↵`) and copy actions for the name, serial number, UDID, username and console link.

## Development

```bash
npm ci
npm run dev      # ray develop, live reload in Raycast
npm run build    # runs the read-only guard, then ray build
npm run lint     # ray lint
npm run guard    # the read-only guard on its own
```

Commands live in `src/*.tsx`, shared views in `src/components/`, and the API client in `src/lib/`. All network access goes through `jamfGet()` in `src/lib/jamf.ts`; the queries built on it are in `src/lib/api.ts`.

## Out of scope

Locking, wiping, blank push, `recon`, running policies, sending or clearing MDM commands, installing or removing profiles, retrieving recovery keys or LAPS passwords, and AI tools. Each of these needs write privileges, so they belong in a separate tool with its own role and review.
