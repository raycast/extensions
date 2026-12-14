# Hue Changelog

## [Add Hue Rooms and Zones widget] - {PR_MERGE_DATE}

- Hue Rooms and Zones widget: shows whether each room and zone is on and how bright, opens Control Groups, turns a room
  or zone on or off, and turns all lights off
- Its Lights preference adds the lights you name to the card, each switched on or off with one click

## [AI tools, Hue app look and bug fixes] - 2026-10-16

### New

- AI tools to control lights, rooms, zones and scenes with Raycast AI
- Tiles look more like the Hue app, with its colors, brightness shading and room and zone icons
- Icons for active scenes and unreachable lights
- Linking starts as soon as the bridge's link button is pressed
- Automatic reconnection when the connection to the bridge drops, for example after sleep or a network change
- The bridge is found again when its IP address changes, without linking again
- Link Again option when the bridge no longer accepts the extension
- Retry action when loading fails

### Improved

- Changes show immediately in every light, room, zone and scene they affect
- Lights, rooms, zones and scenes added or removed in the Hue app show up without reopening the command
- Faster bridge discovery
- Clearer error messages, pointing to the relevant preference where it applies
- Support for bridges using Signify's new certificate
- Renamed Increase and Decrease Color Temperature to Make Cooler and Make Warmer
- Removed the Transition Time preference, which only applied to some changes

### Fixed

- Live updates from the bridge stopping or skipping changes
- Changes hanging when the bridge doesn't respond
- Wrong brightness shown for rooms, zones and scenes
- Errors when holding a room or zone's brightness shortcut
- Make Cooler and Make Warmer jumping to the coolest white from a color
- Brightness actions offered for plugs
- Bridge IP address and Bridge Username preferences clearing while typing
- Toggle All Lights ignoring the bridge preferences
- Loading indicator not showing, or never going away in Control Lights
- Bridge setup toasts showing at the wrong time
- Crash when the saved bridge configuration can't be read
- Typos in color and action names

## [Improvements] - 2026-06-01

- Fix crash when setting a scene with certain light colors
- Fix manual bridge IP setup failing when no bridge was previously discovered
- Downgrade expected network errors (timeouts, connection refused, etc.) and rate limit responses to warnings
- Treat bridge firmware update errors as expected
- Update dependencies

## [Update HTTPS support] - 2025-12-25

- Add CA Certificate
- Fix bridge ID matching
- Drop support for self-signed certificates, as all Hue Bridges can now be updated to use HTTPS with a valid root
  certificate
- Update dependencies

## [Improvements and bug fixes] - 2025-12-23

- Add Windows support
- Improve interactivity when updating lights and groups
- Improve wording
- Fix NaN error in color helpers

## [Fix support for old Hue bridges] - 2024-10-27

- Fix a self-signed certificate bug when connecting to older Hue Bridges

## [Small improvements] - 2024-01-15

- Improve wording in readme and preferences
- Add fallback icon

## [Fix] - 2023-11-21

- Fixed bugs
- Updated dependencies

## [Add plug icon] - 2023-10-18

- Add an icon for a plug

## [Bug fixes] - 2023-08-30

- Hide dimming actions when a light does not support them
- Fix bug where toggling a group on will set its brightness to the lowest possible setting
- Fix “Toggle All Lights” behaviour
  - When no lights are on, all lights will turn on
  - When some, but not all lights are on, the preference will be used (default: Turn all off)
  - When all lights are on, all lights will turn off

### Known issues

- Transition Time preference does not apply to toggling groups, as this causes the group to turn on with minimal
  brightness due to a bug in the Hue V2 API.

## [Bug fix] - 2023-06-30

- Fixed a bug where the extension would not store the username/API key after linking the Hue Bridge

## [Connectivity update] - 2023-06-22

- Connectivity
  - Update Hue Bridge discovery and linking code
  - Add retry action when no Hue Bridge was found
  - Enable setting manual IP address and/or username (API key)
  - Improve how error messages are shown when linking a Bridge
- Front end
  - Use coloured squares with icons in them for lights
  - Improve scene/group gradients
  - Improve responsiveness when toggling groups
  - Rate limit group toggle action
- Rework "Turn Off All Lights" into "Toggle All Lights"
  - Turns off all lights if any are on, turns on all lights if all are off.
  - Updates state in background every 10 minutes to help "stale while revalidate"

## [Hue Extension 2.0] - 2023-04-17

- Show groups and scenes as gradients
- Show lights as tinted icons
- Use rate limiting to improve behaviour when holding down a hotkey and to prevent rate limiting errors
- Update the UI when lights are changed by e.g. the Hue app or a physical switch
- Many improvements under the hood to improve performance, responsiveness and reliability
  - Use Hue API V2: ‘Connected Lighting Interface Protocol’ or CLIP
  - Connect with the Hue Bridge using TLS (HTTPS) and HTTP/2
  - Use a single persistent connection to send and receive data to and from Hue bridge
- Deprecation: It is no longer possible to set/adjust the color (temperature) of a group since this is not supported by
  the Hue API V2. It may be added in the future with a workaround. Please use scenes or individual lights instead.

You will need to re-link your Hue Bridge to use the new version.

## [Fixes and Enhancements] - 2023-03-29

- Fix too many network requests resulting in rate limiting (429) errors
- Update dependencies
- Clean up code

## [Added Hue] - 2022-09-10

- Add command for linking your Hue Bridge
- Add commands for controlling Hue groups, scenes and individual lights
- Add support for changing/setting brightness, color, color temperature and scenes
- Add command for turning off all lights
