# Jamf Pro Lookup

A read-only Raycast extension for Jamf Pro. Search for a Mac, iPhone, iPad, user, group, policy or configuration profile, read what you need in Raycast, and open the record in Jamf Pro when you need to change something.

The extension never changes anything in Jamf Pro. It sends no MDM commands, runs no policies, and can't lock or wipe a device. Those actions stay in the console.

> **Jamf Pro is a paid product.** You need access to a Jamf Pro server (a paid subscription, cloud or on-premises) and an account allowed to create an API role and client on it. The extension itself is free. See [Jamf's pricing](https://www.jamf.com/pricing/); Jamf also offers a [free trial](https://www.jamf.com/request-trial/).

## Security model

- **GET requests only.** The single exception is the OAuth client-credentials token request. Every request goes through one function, which refuses any other method at runtime. The hard limit is the API role: give it read privileges only, and Jamf Pro rejects any write whatever the client sends.
- **Credentials stay with your tenant.** The client ID and secret live in Raycast's encrypted preferences. The Jamf Pro URL must use https and can't contain a login, query or fragment, redirects are refused, and the cached access token is reused only for the same URL, client ID and client secret, so changing any of them fetches a new one.
- **No secrets are fetched or shown.** FileVault recovery keys, recovery lock passwords, LAPS passwords and the Mac lock PIN are never requested: requests to those endpoints are refused before they're sent. Disk encryption is shown as status only (enabled, escrow valid). As a backstop, `scrubSecrets()` drops response fields whose names look like a key, password, passcode, token or secret, unless the name ends in a status word such as Status, Present or Enabled. Configuration profile payloads are stripped for the same reason, since they can embed Wi-Fi or VPN passwords.
- **Tokens stay out of logs.** The token, client secret and Authorization header are never logged.
- **Minimal personal data.** Every search result, list, lookup table and detail view is reduced to the fields it displays before it's cached. Local accounts, IP and MAC addresses, IMEI and ICCID, purchasing data, lost-mode details, scope limitations and the admin who issued an MDM command are dropped, and from user records only the username and real name are kept. Script parameters and profile payloads never reach the UI or the cache.
- **What's stored on your Mac.** Those reduced records are kept in Raycast's cache, separately for each Jamf Pro URL and client ID, so they load instantly next time and switching to a more restricted API client never shows what the previous one could read. The cache is files on disk; only Raycast's local storage is documented as encrypted. Entries for a URL or client you no longer use stay until Raycast clears them. Local storage holds the access token (until it's replaced) and your recently viewed devices per URL and client ID: name, model, serial number, UDID, assigned user, building, OS version, managed status and last check-in.
- **Extension attribute values are shown as-is.** If your tenant stores a secret in an extension attribute, the extension displays it. Keep secrets in LAPS or a secrets manager, not in extension attributes.
- **No AI tools.** The extension registers no Raycast AI tools.

## Setup

Requires Raycast for macOS and Jamf Pro 11.7 or later.

### 1. Create a read-only API role

In Jamf Pro, go to **Settings → System → API roles and clients → API Roles** and create a role with these privileges:

| Privilege | Needed for |
| --- | --- |
| Read Computers | Search Computers, Search Users, group members and their assigned users, Server Info |
| Read Computer Extension Attributes | Extension attributes in computer details |
| Read Smart Computer Groups, Read Static Computer Groups | Browse Computer Groups, Server Info |
| Read Mobile Devices | Search Mobile Devices, Search Users, Server Info |
| Read Smart Mobile Device Groups, Read Static Mobile Device Groups | Browse Mobile Device Groups, Server Info |
| Read Policies | Search Policies, Server Info |
| Read macOS Configuration Profiles | Search Configuration Profiles, Server Info |
| Read Users | Search Users, Server Info |
| Read Buildings, Read Departments, Read Sites | Location search and the Site filter |
| Read Activation Code | Organization name in Server Info |

Don't grant **View Disk Encryption Recovery Key**, **View Local Admin Password** or any create, update, delete or send-command privilege. The extension doesn't need them, and leaving them out means leaked credentials can't change devices or reveal recovery keys and passwords. They can still read your inventory (users, serial numbers, policies), which is sensitive, so treat the client secret like any other admin credential. Privilege names vary slightly between Jamf Pro versions.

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

Run **Server Info**. If it shows your Jamf Pro version and device counts, the URL, credentials and role are working. If a command later reports a 403, the role is missing the privilege listed for that command above.

## Commands

| Command | What it does |
| --- | --- |
| Search Computers | Search by name, serial number, asset tag, username, real name, building, department or room, and filter by site (each search checks up to 1,000 computers for that site). With an empty search box it shows recently viewed Macs. The detail view opens with a health summary, the MDM command queue (pending and failed) and extension attributes, with hardware, OS, security and location in the sidebar. |
| Search Mobile Devices | Search iPhones, iPads and Apple TVs by name, serial number, asset tag, UDID or username. Details include storage, battery, location and security (Activation Lock, passcode compliance, Data Protection, lost mode). |
| Search Users | Find a Jamf user and list the computers and mobile devices assigned to them. |
| Browse Computer Groups | Smart and static computer groups with member counts. Open a group to see its members and their assigned users. |
| Browse Mobile Device Groups | Smart and static mobile device groups with member counts. Open a group to see its members. |
| Search Policies | Triggers, frequency, scope, packages and scripts. Open a scoped group to see its members. |
| Search Configuration Profiles | Level, distribution method and scope. Profile payloads are removed as soon as they arrive and are never shown or cached. |
| Server Info | Jamf Pro version, organization, managed and unmanaged computers, mobile devices, catalog size (policies, profiles, groups, users) and enabled features. |

Every device row and detail view has **Open in Jamf Pro** (`⌘↵` in lists, `↵` in detail views) and copy actions for the name, serial number, UDID, username and console link, where available.

## Out of scope

Locking, wiping, blank push, `recon`, running policies, sending or clearing MDM commands, installing or removing profiles, retrieving recovery keys or LAPS passwords, and AI tools. Each of these needs write privileges, so they belong in a separate tool with its own role and review.
