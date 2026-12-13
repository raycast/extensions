# Audio Descriptions

Toggle spoken descriptions of visual details in videos that include an audio description track.

Prefer a narrated track that describes actions and scenery between lines of dialogue. The player and video must support audio descriptions. The command leaves VoiceOver alone.

## How to use it

Run **Toggle Audio Descriptions** or assign it a hotkey in Raycast. Each run flips the current preference and shows the confirmed state in a HUD.

To check the switch manually, open **System Settings → Accessibility → Audio Descriptions** and look for **Play audio descriptions when available**.

## Compatibility

Requires a Mac with the Audio Descriptions setting. Uses the macOS MediaAccessibility framework to read the preferred track and a private setter to change it. A macOS update could change how this works. If the new value cannot be verified, the command reports an error.

[Apple’s guide to this setting](https://support.apple.com/guide/mac-help/mchl2a14f1c5/mac)
