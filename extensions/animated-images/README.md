# Animated Image Autoplay

Toggle automatic playback of GIFs and other animated images in supported Mac apps.

Pause looping images while reading, then allow them to play again. Apps such as Messages and Safari can honor this setting. Video autoplay and Reduce Motion have separate controls.

## How to use it

Run **Toggle Animated Image Autoplay** or assign it a hotkey in Raycast. Each run flips the current preference and shows the confirmed state in a HUD.

To check the switch manually, open **System Settings → Accessibility → Motion** and look for **Auto-play animated images**.

## Compatibility

Uses private libAccessibility functions provided by macOS. The command checks that the functions are available before changing the setting. A macOS update could change how this works. If the new value cannot be verified, the command reports an error.

[Apple’s guide to this setting](https://support.apple.com/guide/mac-help/mchla3c4f1da/mac)
