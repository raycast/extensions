# Ambient Music for Raycast

Calm, never-looping ambient music that runs from your menu bar. The music is generated on your Mac as it plays, so there is nothing to download and no track to repeat.

This is the Raycast version of the [Ambient music morph for Empryo](https://github.com/edheltzel/empryo-ambient-music). It uses the same sound engine and the same 24 styles.

## Install

Install **Ambient Music** from the Raycast Store, then run **Ambient Music Player** once to put the player in the menu bar.

## Features

- **Menu bar player**: play or stop, volume, and every style in one menu. The music keeps playing in the background after the menu closes.
- **24 styles** in four groups (Primordial, Kindle, Amnion, Bloom), plus **Favorites** and **Yours**, including two white-noise rain styles for focus: Amniotic rain and Spore rain.
- **Browse Ambient Music Styles**: filter by name or by noise color, favorite a style, remove your own.
- **Noise colors**: white, pink, brown, or a brown-white blend, each shown with its top frequency.
- **Follows your agents**: livelier while one is working, with a chime when something waits for you. See [Agent hooks](#agent-hooks).
- **Pauses when you're away**: stops while the display is asleep, so it does not keep your Mac awake.
- **Quiet start**: the music does not start with Raycast unless you turn that on in the preferences.
- **Describe your own**: describe a mood and AI writes a new style. See [Describe your own](#describe-your-own).
- **Play a link**: SoundCloud or a direct audio stream. YouTube does not play.
- **Shortcut**: give **Play or Stop Ambient Music** a hotkey such as ⌥⌘P in Raycast.

## Commands

| Command                     | What it does                                                  |
| --------------------------- | ------------------------------------------------------------- |
| Ambient Music Player        | The player in the menu bar.                                   |
| Play or Stop Ambient Music  | Plays or stops. Made for a hotkey.                            |
| Browse Ambient Music Styles | All styles with search, a noise filter, favorites and volume. |
| Create Ambient Music Style  | Writes a new style from a description.                        |
| Play Audio Link             | Adds a SoundCloud or audio link and plays it.                 |
| Set Ambient Music Volume    | Sets the volume, 0 to 100.                                    |
| Send Agent Signal           | Tells the music an agent is working, done, or waiting.        |

## Describe your own

There are two ways to make a style from a description:

- **In Raycast AI**: mention the extension in AI Chat or Quick AI, for example `@ambient-music make me rain on a greenhouse roof, a slow Rhodes, no drums`. Raycast AI picks the values and the style starts playing. This needs Raycast Pro.
- **Create Ambient Music Style command**: type the description in the form. It uses Raycast AI when you have it. Or pick a Claude Code or Codex subscription already installed on your Mac (the `claude` or `codex` command line tool) under the extension preference **Describe Your Own With**. They only run when you pick them there.

New styles are listed under **Yours**. Hold ⌥ in the menu bar menu to remove one, or use the Remove action in Browse Ambient Music Styles.

## Agent hooks

Raycast does not know what your coding agents are doing, so they report in with a link. Raycast asks once whether to allow it.

```sh
open -g "raycast://extensions/edheltzel/ambient-music/agent-signal?arguments=%7B%22event%22%3A%22working%22%7D"
```

| Event     | Effect                                           |
| --------- | ------------------------------------------------ |
| `working` | The music gets livelier.                         |
| `done`    | The music calms down and a two-note chime plays. |
| `waiting` | A three-note chime plays.                        |

For Claude Code, call `working` from a `UserPromptSubmit` hook, `done` from a `Stop` hook and `waiting` from a `Notification` hook.

## Sound quality

| Setting      | What changes                                                                      |
| ------------ | --------------------------------------------------------------------------------- |
| Performance  | Lightest on your computer. Bells and hiss sound duller and the echo fades sooner. |
| Balanced     | The default. Close to full detail with a medium echo, at much less work.          |
| High quality | Full detail and the longest echo. Uses the most CPU and battery.                  |

## What differs from the Empryo morph

| Empryo                                                  | Raycast                                               |
| ------------------------------------------------------- | ----------------------------------------------------- |
| Player strip above the message box or in the status bar | Menu bar item, with or without the style name         |
| Settings dialog                                         | Extension preferences and Browse Ambient Music Styles |
| Waves that move with the music                          | Not shown: a menu bar icon cannot animate             |
| Follows Empryo agents on its own                        | Agents report in through Send Agent Signal            |
| Pauses while the window is hidden                       | Pauses while the display is asleep                    |

## How it works

Raycast extensions cannot play generated sound themselves. The extension starts a small hidden helper (run by the `osascript` that ships with macOS) which loads the sound engine in an invisible web view. Commands write what should play to a file in the extension's support folder and the helper follows it. The menu bar refresh, and each command that changes the music, renew a short lease while music plays. The helper quits within about 3 seconds of Stop, and on its own 2.5 minutes after the last renewal or 30 seconds after its web view stops responding, so nothing is left running if you quit Raycast or disable the extension. Keep the Ambient Music Player in your menu bar, with background refresh on (Raycast turns it on the first time you open that command), so the music keeps its lease.

## License

MIT
