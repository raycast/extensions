# Quackless

macOS turns your music and videos down when you join a call. Quackless keeps them at full volume, and you control it from Raycast.

![Quackless in Raycast](media/quackless.png)

## Setup

The sound is handled by the free [Quackless app](https://github.com/yosofbadr/quackless), because Raycast can't run in the background for a whole call. Install it once with [Homebrew](https://brew.sh):

```sh
brew install yosofbadr/tap/quackless
quackless on
```

Allow audio recording when macOS asks. After that, these commands open the app for you if it isn't running.

## How to use it

- **Toggle Call Volume Protection** turns Quackless on or off.
- **Toggle Mac Microphone Lock** stops Bluetooth headphones switching to muffled call sound.
- **Call Audio Status** shows what's happening and lets you change the settings.

## Good to know

- Nothing is recorded or sent anywhere.
- Sound from the call app isn't protected. For a call in your browser, that can include other tabs.
- Apple doesn't officially support this, so a macOS update could break it.
