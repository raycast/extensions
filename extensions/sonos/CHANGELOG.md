# Sonos Changelog

## [Now Playing Widget] - {PR_MERGE_DATE}

- Added a **Now Playing** Root Search widget (`Widget.Media`) displaying artwork, track info, live progress, and playback/volume/group controls.
- Fixed a race condition in Sonos discovery when multiple calls initialize `SonosManager` concurrently.

## [Fix] - 2026-08-21

- Reduced background playback-state refreshes to once per minute.

## [Bug fix] - 2026-05-20

- Fix an error when setting the active group while another Sonos command is using the event listener port

## [Improvement] - 2024-05-10

- Display the volume change after executing increase and decrease volume commands

## [Bug fix] - 2024-04-24

- Handle the case where the explicit group choice is no longer available to control

## [Bug fix] - 2024-03-25

- Catch an error that happens when toggling playback in a group without any media selected

## [Feature] - 2024-03-15

- Adds volume step setting for adjusting the speed of volume changes

## [Feature] - 2024-02-08

- Enable filtering in the list of availble groups

## [Initial Version] - 2024-02-06
