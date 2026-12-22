# SoundBar

Each app's volume, mute, equalizer and output on your Mac, from [SoundBar](https://soundbarmac.com), the volume mixer for Mac.

macOS has one volume for every app. SoundBar gives each app its own, up to 200%, with its own equalizer and output device, in the MacBook's notch or the menu bar. This extension asks the running SoundBar app through its `soundbar` command and does exactly what SoundBar's own sliders do.

**SoundBar is a paid Mac app.** The free trial lasts 3 days with every feature, and needs no account or card. After that, SoundBar is a one-time purchase, with no subscription. See [soundbarmac.com/pricing](https://soundbarmac.com/pricing). The extension itself is free, but it needs SoundBar installed to do anything.

## Commands

- **Volume Mixer**: every app with sound open, the ones playing first, then the Mac's output and the microphone, each with its level drawn beside its figure. Mute an app, turn it up or down (⌘↑ and ⌘↓), set its volume from 0 to 200%, give it an equalizer preset, send it to its own output device, play or pause it, or reset it to how it plays without SoundBar. ⌘D opens a panel with the app's slider, its equalizer, where it plays, its balance and its channels.
- **Switch Output Device**: choose where the Mac plays, or play on several devices at once (⌘↩ adds a device). Shows each device's volume, how it connects and the battery of Bluetooth headphones.
- **Switch Microphone**: choose the Mac's microphone, or mute it in every app.
- **Apply Profile**: apply one of your SoundBar profiles, a whole mix saved under a name.
- **Sound Settings**: turn night mode, loudness match, lowering apps during calls, pausing the music, the media keys and the speaker boost on or off, and start a sleep timer.
- **Set App Volume**, **Mute or Unmute App**, **Mute or Unmute Every App**, **Set Mac Volume**, **Mute or Unmute Microphone**, **Toggle Night Mode**, **Play or Pause**, **Start Sleep Timer** and **Open SoundBar**, to run from root search or give a hotkey.

## Widgets

Add them to the top of Raycast's root search from Manage Widgets. They stay live while Raycast is open.

- **Apps Playing**: the apps playing sound now, each app's icon in a ring filled to its volume, and mute a click away.
- **Sound at a Glance**: where your Mac plays and at what volume, the microphone's level, how many apps are playing, and your headphones' battery.
- **Now Playing**: the song SoundBar shows, with its cover and how far into it the player is, and play, pause, next and previous. The cover and the progress need SoundBar 1.4.1 or later.
- **Output Devices**: every output device, the one your Mac plays on first, each a click from being the output.
- **Headphones Battery**: the battery of your headphones as rings: each AirPod and the case, or one ring for each pair connected.
- **Microphone**: your Mac's microphone and its input level, with mute for every app a click away.
- **Sleep Timer**: SoundBar's sleep timer counting down, and a new timer a click away.
- **Sound Settings**: night mode and SoundBar's other switches, each on or off with a click.
- **Profiles**: your SoundBar profiles, each applied with a click.

## Requirements

- [SoundBar](https://soundbarmac.com) 1.4.1 or later, running: a paid app with a 3-day free trial ([pricing](https://soundbarmac.com/pricing)).
- macOS 15 or later.
- **Control SoundBar from Terminal and AI assistants** turned on in SoundBar → Settings → Integrations. The extension asks SoundBar through its `soundbar` command, which answers only when this is on.

Everything happens on your Mac. The command talks to SoundBar over a socket in your own Library folder, and nothing listens on the network. SoundBar never records or passes on sound: the extension sees the names of apps and devices, numbers, and the song's name and cover, which SoundBar writes to a file in your own Library while a song plays.
