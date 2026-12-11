# Guitar Tools

A Raycast extension that provides tools that guitarists use in separate applications.

## Features

- Chromatic tuner with a large note and octave display, frequency and cents deviation
- Vertical gauge: sharp above the center, flat below it, green within ±3 cents
- Continuous audio capture with visible input level, silence and clipping indicators
- Select your audio input device, pause/resume listening or restart capture
- Saved input selection is preserved; new users start with the macOS default input
- Metronome with click, wood block, cowbell or drum grooves, tap tempo, time signatures, subdivisions and volume

### Future Features

- Guitar fretboard practice tool

## Requirements

- macOS
- [SoX](https://sox.sourceforge.net/): install with Homebrew using `brew install sox`
- Allow Raycast to access the microphone in macOS System Settings

## Usage

1. Search for **Chromatic Tuner** in Raycast.
2. Allow a short stabilization period when capture starts.
3. Play one string at a time and let it ring.
4. Bring the cursor to the green center line. Positive cents mean sharp (loosen the string); negative cents mean flat (tighten it).

The reference pitch is A4 = 440 Hz. The tuner accepts detected frequencies from 35 to 1800 Hz. The input level shows RMS dBFS after filtering; it is not the pitch or tuning deviation.

### Audio Input and Controls

Open the Action Panel (`Cmd+K`) to:

- **Pause Listening / Resume Listening** (`Enter`).
- **Select Audio Input Device** (`Cmd+Enter`): choose an interface or the system default. This changes only the tuner's input, not the Mac's audio settings. Press `Esc` to return to the tuner.
- **Restart Capture** (`Cmd+R`): refresh device availability and restart the stream.

Capture stops when switching inputs, pausing or leaving the command. The extension does not play back or save your audio, and no audio is sent over the network.

## Metronome

Search for **Metronome** in Raycast and press `Enter` to start or stop it. The metronome keeps playing after you close Raycast. Open the command again to change the settings or stop it.

- **Tap Tempo** (`Cmd+T`): tap at least twice to set the tempo.
- **Tempo**: `Cmd+↑` / `Cmd+↓` for 1 BPM, `Cmd+Option+↑` / `Cmd+Option+↓` for 5 BPM, **Enter Tempo…** (`Cmd+Enter`) or **Common Tempos** (`Cmd+B`). The tempo ranges from 30 to 300 BPM.
- **Sound** (`Cmd+J`): click, wood block, cowbell, or rock, pop, funk and shuffle drum grooves.
- **Time Signature** (`Cmd+M`) and **Subdivision** (`Cmd+D`, click sounds only).
- **Volume**: `Cmd+→` / `Cmd+←`, or **Set Volume** (`Cmd+Shift+V`).

The sound is synthesized locally and played through the Mac's default output with SoX.

## Troubleshooting

- **SoX not installed**: run `brew install sox`.
- **No audio data / capture failed**: check the interface connection, select the correct input and verify Raycast's microphone permission.
- **Signal received, no note**: play one string at a time. Avoid chords, excessive noise or a signal that is too quiet.
- **Clipping**: reduce the interface's input gain.
- **Disconnected input**: select an available input or reconnect the device, then refresh the list.

Unlike the previous half-second recordings, the capture stays open and feeds overlapping analysis frames. A 30 Hz high-pass filter, residual DC removal and a startup settling period reduce transient interference. Very low frequencies, low-confidence detections and silence are rejected rather than shown as notes.
