# Changelog

## [Amphetamine Session Widget] - {PR_MERGE_DATE}

- Start and end sessions in Root Search and see a live countdown. The widget includes the date when a session ends on another day.
- Set a default duration for the widget or choose a preset, custom duration, or end time for one session.
- Configure New Session now accepts only positive whole numbers of minutes or hours. Leave the duration blank to use Amphetamine’s default.

## [Improve README] - {PR_MERGE_DATE}

- Rewrite the README to explain what each command does.

## [Restore Configure Session defaults] - 2026-08-27

- Pre-fill the Configure Session duration and unit in Raycast v2 and remember the last entered values between launches.

## [Quick Start Session command] - 2026-07-14

- Add a Quick Start Session command: type hours, minutes, and seconds inline to start a session
  without opening a form. Leave the fields empty for a session with no time limit.
- New preference on the command to allow the display to sleep during the session.

## [Require a fresh until-time on each launch] - 2026-06-15

- The configurable session command no longer restores a past until-time. The Until Time mode
  now starts empty and requires you to choose a future time.

## [Add until-time option for configurable sessions] - 2026-05-25

- Add an until-time option to the configurable session command.

## [1.0.2] - 2025-01-10

- No longer reset Session duration when changing its Interval
- Now preserve the previous Session duration/interval when submitting a new Session with Duration

## [1.0.1] - 2022-06-22

- Add command Get Remaining Time command to retrieve the current session remaining time.
- Add command Start Session with Duration command to start a new Amphetamine session with a specific duration (it can be in minutes or in hours).

## [1.0.0] - 2022-06-05

- Add commands start and end
