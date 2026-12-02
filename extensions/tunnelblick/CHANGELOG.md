# Tunnelblick Changelog

## [Live Connection Status] - {PR_MERGE_DATE}

- Show Raycast's loading indicator and the current Tunnelblick stage while a configuration is connecting or disconnecting
- Show the configurations right away while their states load
- Keep the states up to date while the command is open, including changes made in Tunnelblick
- Fix a configuration still showing as connected after disconnecting it without leaving the command
- Fix configurations that are still connecting showing as connected
- Report success only after Tunnelblick confirms the connection is up or down, and show an error when connecting fails
- Allow cancelling a pending connection
- List the configurations connected to most often and most recently first (optional, on by default)
- Offer opening Tunnelblick's "VPN Details" window, with the connection log, when connecting or disconnecting fails
- Launch Tunnelblick in the background when it isn't running, without opening its "VPN Details" window, and show a message while it starts
- Don't relaunch Tunnelblick when refreshing after it was quit; offer to launch it instead
- Show received and sent traffic for connected configurations (optional, on by default)
- Offer "Disconnect All" only while a configuration is active, refresh the list after it and move it to `⌃ + ⇧ + X` (`⌘ + ⌫` is reserved by Raycast)
- Support configuration names containing quotes or commas
- Migrate to the latest Raycast API and `@raycast/utils`
- Use a sharper extension icon, taken from the Tunnelblick app
- Update the screenshots

## [Fix] - 2026-10-10

- Fix the command failing with "Cannot read properties of undefined (reading 'then')" after loading the configurations

## [Fix] - 2023-11-01

- Fixed a typo

## [UX Improvements] - 2023-07-13

- Add a README and metadata screenshots.
- Perform migrations for the latest APIs.
- Updated tunnelblick command interface:
- Fix list icons
- Add a tag showcasing the connection status

## [Initial Version] - 2022-12-01
