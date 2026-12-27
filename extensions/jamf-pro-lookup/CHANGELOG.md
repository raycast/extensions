# Jamf Pro Lookup Changelog

## [Initial Version] - {PR_MERGE_DATE}

- Search Computers by name, serial, asset tag, user, and location (building / department / room), with a Site filter and recently-viewed history.
- Search Mobile Devices (iPhone / iPad / Apple TV) with recently-viewed history.
- Search Users and view the computers and mobile devices assigned to them.
- Browse Computer Groups and Mobile Device Groups, with member counts and drill-in.
- Search Policies and Configuration Profiles, with cross-navigation from a scope to its group members.
- Jamf Server Info: version, organization, managed vs. unmanaged computer split, mobile device count, catalog scale (policies, configuration profiles, smart/static groups, inventory users), and feature flags.
- Triage-first computer detail: health headline, MDM command queue, and extension attributes.
- Read-only: only GET requests are sent (plus the OAuth token request), recovery keys and LAPS passwords are never requested, and configuration profile payloads are dropped on arrival and never shown or cached.
