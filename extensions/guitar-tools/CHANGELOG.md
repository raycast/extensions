# Guitar Tools Changelog

## [Continuous Tuner and Metronome] - {PR_MERGE_DATE}

- Keep one audio capture open instead of restarting SoX for each half-second recording.
- Add a vertical cents gauge, large note display, input level and clear capture errors.
- Improve startup stabilization, silence handling and note stability.
- Preserve saved audio inputs and add pause, resume and restart actions.
- Open the audio input picker as its own screen, so `Esc` returns to the tuner.
- Add a Metronome command with click and drum sounds, tap tempo, time signatures, subdivisions and volume.

## [Audio Device Selection] - 2026-01-15

- Added audio device selection via Action Panel (Cmd+K) in the tuner
- Added visual indicator showing the currently selected audio device
- Added support for external audio interfaces and sound cards

## [Initial Version] - 2026-01-15
