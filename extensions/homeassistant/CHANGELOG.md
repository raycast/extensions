# Home Assistant Changelog

## [Fix Excessive Disk Writes] - {PR_MERGE_DATE}

- Write the cached Home Assistant states at most once per minute instead of on every entity update. A single menu bar refresh could rewrite the whole states cache dozens of times, which added up to tens of gigabytes of disk writes per day.
- Background refreshes of menu bar commands no longer read or write the states cache by default. The new `Cache States During Background Refresh` preference turns it back on; with it every background refresh saves the complete list of entity states to disk.

## [Calendar Events] - 2026-12-24

- Prevent repeated Home Assistant errors when no calendar entities are available.

## [Root Search Widgets] - 2026-12-20

- Add Root Search widgets for climate devices, to-do lists, chosen entities, the media player, batteries, lights and covers, weather and calendar
- Set the target temperature, operation, preset, fan and swing mode of climate devices, complete to-do items, control playback and toggle lights and covers from the widgets. Door, garage and gate covers ask for confirmation first
- Choose the entities of a widget from its actions, or with the Choose Widget Entities command for the Entities widget
- Add the Control Climate Device command, which the climate widget opens for a device
- Add the Add To-Do Item command, also available as an action of the to-do widget
- Widgets require Raycast 2.16 or newer

## [Fix fan speed control with fractional speed steps] - 2026-12-17

- Fix Speed, Speed Up and Speed Down failing for fans whose `percentage_step` is not a whole number (e.g. fans with 3, 6 or 7 speeds), by sending the percentage as a number instead of a string

## [Fix camera grid freeze and refresh] - 2026-12-07

- Fix Raycast freezing when opening the Cameras command by passing snapshot file paths instead of base64 data URIs to the grid
- Fix camera snapshots not refreshing by writing each snapshot to a new file and cleaning up old ones
- Show the live camera stream on the camera detail page, falling back to the latest snapshot

## [Fix Assist pipeline selection, errors and conversation memory] - 2026-11-30

- Assist now opens on Home Assistant's preferred pipeline instead of the first one in the list, and remembers the pipeline you pick
- Fix "invalid agent ID" for pipelines saved with the legacy `homeassistant` conversation agent id, by sending `conversation.home_assistant` instead
- Show Home Assistant's error message instead of "unknown error" when a WebSocket request is rejected
- Send the `conversation_id` back with each request, so the agent remembers earlier turns of the conversation. It resets on Clear Conversation and when the pipeline changes
- Clear the search field and show the request as soon as it is sent, ignore a second send while one is in flight, and put the text back in the field on an error
- Show the selected message in full in a detail pane while the search field is empty

## [Fix controls for non-editable helpers] - 2026-11-11

- Show Toggle, Turn On and Turn Off actions for `input_boolean` entities that are defined in YAML (or otherwise not editable in the UI). The `editable` attribute only says whether the helper's config can be edited, not whether it can be controlled
- Show Start, Pause and Cancel actions for non-editable `timer` entities for the same reason

## [AC Menu] - 2026-10-13

- Add a menu bar command for cooling-capable climate entities with power, temperature, mode, fan, swing, and preset controls, plus a command to toggle menu visibility
- Refresh device state after controls and manual refresh to keep the menu status in sync with Home Assistant integrations

## [Fix crash on unpressed input buttons] - 2026-10-08

- Fix "Invalid time value" crash in entity lists when an `input_button` has never been pressed or is unavailable

## [Fix Quicklink search filtering] - 2026-09-25

- Fix "Save as Quicklink" opening entity list commands (including Cameras and Zones) without applying the entity filter, requiring an extra keystroke before the intended entity showed up

## [Entity Customization] - 2026-08-29

- Add local rename, hide, and favorite actions for entities in list commands
- Add Entity Settings command to manage hidden entities, custom display names, and favorites
- Add Save as Quicklink action to create Raycast quicklinks for entity list commands

## [Add contributor] - 2026-08-10

- Add mattiacolombomc to the contributors list

## [Fix .local resolution picking unbracketed IPv6] - 2026-08-10

- Prefer mDNS A records (IPv4) when resolving `.local` hostnames, falling back to an AAAA record only if no A record arrives before the timeout
- Wrap IPv6 literals in brackets before substituting them into the instance URL, fixing "Invalid URL: ws://fd6c:…:8123/api/websocket" on IPv6-enabled networks

## [Update] - 2026-08-03

- Show multiple zones for person entities

## [Update] - 2026-04-20

- Add custom headers on all request

## [Update] - 2026-03-24

- Show entity area/room names as subtitles in entity lists

## [Fix] - 2026-03-24

- Fix "Show Entity IDs" preference

## [Fix] - 2026-03-15

- Use translations for services if available
  - Fallback to service slug when no translation is available

## [Fix] - 2026-02-01

- Improved history chart contrast (axis labels and grid lines) for Raycast light/dark appearance

## [Update] - 2026-01-09

- Added history chart to sensors inspired by the Home Assistant when viewing attributes of entity

## [Fix] - 2025-11-14

- Replaced deprecated `kelvin` attribute with `color_temp_kelvin` for lights actions
- Fixed max_color_temp_kelvin always being rounded incorrectly in the `Color Temperature` action
- The Actions `Color Temperature Down` and `Color Temperature Up` now will not render when the entities current color temperature is already at the minimum or maximum, respectively

## [Windows] - 2025-08-25

Add Windows support

## [AI Tools Enhancement] - 2025-04-29

- Improved `get-entities` tool to only return essential entity information
- Added `get-attributes` tool to fetch entity states and attributes
- Enhanced `run-service` tool to ensure each call only contains entities that need the same operation
- Added comprehensive AI instructions for handling Home Assistant device control
- Added a new example prompt to the AI Extension

## [Update] - 2025-03-13

- Added preference to Dashboard command to allow opening specific HA page.

## [Update] 2025-03-10

- Added Custom Entities command to allow to add specific entities to the list.

## [✨ AI Enhancements] - 2025-02-21

- Added AI tools.

## [Update] - 2024-12-17

- Fixed grammar in alert message of the `Updates` command.
- Removed unnecessary emoji from the update status of the `Updates` command.

## [Update] - 2024-12-16

- Updated search bar placeholder of the `Assist` command.
- Fixed icon color of the `Assist` command.

## [Update] - 2024-12-06

- Renamed `Mediaplayers` and `Mediaplayer Menu` commands to `Media Players` and `Media Player Menu`.
- Updated action icons for the `Stop` action in `Vacuum Cleaners` and `Mediaplayers` commands.
- Updated shortcuts that were removed because they are reserved by Raycast.
- Rewritten command descriptions for better readability and conciseness.

## [Update] - 2024-09-19

- Corrected typos and improved the overall readability of the extension documentation and interface.

## [Update] - 2024-09-18

- Enhanced the display of climate entity states to show temperature and operating mode in separate item accessories with icons.
- Added new fan and swing modes actions when applicable to the climate entity.
- Added toast messages to climate actions.

## [Weather] - 2024-07-25

- Use `weather.get_forecasts` to receive weather forecasts (required since Home Assistant `2024.07`)
- Add sun entity support for weather menu command
- Add `Services` and `Run Service` command to be able to call Services (including Quicklinks/Deeplinks)
- Menu items show the last update/last change info
- Add `Calendar` and `Calendar Menu` command

## [Update] - 2024-04-06

- Sort `StatesList` in alphabetical order

## [Update] - 2024-01-27

- Add three Single Entity Menu Commands, two disabled by default

## [Update] - 2024-01-19

- Make use of cache for faster loading of entities

## [Companion] - 2023-12-22

- Add support for Home Assistant Companion app

## [New Logo] - 2023-09-30

- Use the new Home Assistant logo

## [Fix] - 2023-09-10

- Notifications could not be opened from the Menubar and instead throw an error
- Fix possible crashes when commands are not enable

## [Fix] - 2023-08-15

- Updates from HACS will be shown in the menu regardless of the update entity states

## [HACS-Menu] - 2023-08-03

- Add HACS updates to menubar
- Add `Update without Backup` menu to support updates for integration which does not support backups

## [Menu] - 2023-07-25

- Add Media Player Menu Bar command
- Add Entities Menu Bar command to allow to add specific entities in the Menu Bar
- Add Lights Menu Bar command
- Add Covers Menu Bar command
- Add Batteries Menu Bar command
- Notifications menu now contains battery low battery states as well as updates

## [Modernize] - 2023-07-16

- Add support for switching assist pipelines
- Persistent Notifications can now be dismissed in the menu bar

## [Fix] - 2023-06-25

- Use nearest resolve url also for http requests

## [Fix] - 2023-06-24

- Get persistent notifications via websocket API instead of entities because since 2023.06 the entity option does not exist anymore

## [Update] - 2023-06-14

- Add home network detection to switch between an internal url and an external one
- Add `Connection Check` root command
- Add support for `.local` urls (mDNS)

## [Update] - 2023-05-04

- Hide hidden or disabled entities
- Add `Assist` root command

## [Fix] . 2023-03-15

- Inject https agent only on `https` urls - fix [#5358](https://github.com/raycast/extensions/issues/5358)

## [Fix] - 2023-03-08

- Fixed that some commands didn't fully support ignore certs preference.

## [Weather Menu Bar] - 2022-11-28

- Add weather entity menubar command

## [Fix Script Edit Action] - 2022-11-19

- Fix wrong entity id when edit a script

## [Timestamps] - 2022-11-14

- Add `last_updated` and `last_changed` states as tooltip as well as to the attributes list
- Add HACS pending updates to `Updates` command if HACS is installed

## [Video Stream Actions] - 2022-11-01

- Add action to open a camera video stream in VLC, IINA and the Browser

## [Zones] - 2022-10-31

- Add Grid View support for cameras
- Add QuickLook support for cameras in Grid View
- Add sections for `Update`, `Motions` and `Windows` commands
- Add `Zones` command
- Persons will now show the avatar if available
- Add icon support for `device_tracker` entities
- Add `Copy Key to Clipboard` action to attribute list items
- Add `Open in Google Maps` action for persons

## [Window Support] - 2022-08-09

- Add icon and state support for window device class
- Add actions to `Edit` or `Debug` scripts or automations in the browser
- Add action to `Edit` scenes in the browser
- Add Notifications Menubar
- Add icon support for device classes `power_factor` and `energy`

## [Fan entity support] - 2022-06-18

- Adds support for Fan entities

## [Weather entity support] - 2022-05-03

- Add support for weather entities (daily and hourly)

## [Dynamic temperature options] - 2022-05-02

- The properties of base temperature options for climate entities (min_temp, max_temp, and target_temp_step) are now used for the climate entity instead of a hardcoded list

## [Add door support] - 2022-04-24

- Add icon and state support for device class `door`
- Add root command `Doors` to filter entities of device class `door`
- `update` entities now show `in progress` state when an update is running

## [Add support for update entities] - 2022-04-08

- Add support for update entities from HA 2022.04
- Add Turn On and Turn Off actions for media players

## [Added support for helpers and auto camera image fetching] - 2022-04-03

- Increase max. entities to `1000`
- Remove Initial state flickering
- Camera now auto fetch the image
- Add `Helpers` root command
- Add `input_boolean` support
- Add `input_number` support
- Add `input_datetime` support
- Add `input_select` support
- Add `input_button` support
- Add `input_text` support
- Add `timer` support
