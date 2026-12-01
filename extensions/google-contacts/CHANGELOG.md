# Google Contacts Changelog

## [Better Search and Sorting] - {PR_MERGE_DATE}

- Search ignores accents and shows the best matches first
- Names starting with letters such as Ł, Ś or Ż get their own section
- Add a Sort Contacts By preference
- Make last name optional in Quick Add Contact and the contact form
- Show contact names in AI tool confirmations and fix its duplicate warning
- Simplify the README

## [1.0.2] - 2026-04-28

- Show an actionable error in Raycast when the Google People API is disabled in the user's project, instead of dumping the raw 403 response from Google
- Add a Troubleshooting section to the README

## [1.0.1] - 2026-04-13

- Fix `search` operation timing out (600s max) when the AI tool is called without a query; it now returns a single page of contacts instead of paginating the entire address book

## [Initial Release] - 2026-04-03

- Search Contacts with List, Detail, and Grid view modes
- Create Contact form with primary and additional fields
- Quick Add Contact from the command bar
- Edit and delete contacts with confirmation
- Google Contacts AI tool for Raycast AI
- Google OAuth PKCE authentication (bring your own Client ID)
