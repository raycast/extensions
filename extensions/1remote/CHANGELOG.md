# 1Remote Changelog

## [Safer Edits and Invalid Entries] - {PR_MERGE_DATE}

- Save only the fields you changed, and leave the rest of the connection as it is.
- Stop an edit, duplicate or delete when 1Remote has switched to another database since the list was loaded.
- Skip connections with invalid data and show how many were skipped.
- Reject a connection name that is only spaces.

## [Initial Version] - 2026-12-30

- Search all 1Remote connections, sorted by most recently used, and filter them by tag.
- Connect to one connection, or to every connection with a given tag.
- Edit name, address, port, user name, domain, tags, note and color.
- Duplicate and delete connections.
- Find `1Remote.exe` and its database automatically, in portable and AppData installs.
- Choose the database file with a file picker in the preferences.
- Show why the database cannot be read, with actions to reload or open the preferences.
- Only accept ports from 1 to 65535 when editing a connection.
