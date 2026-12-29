# Jump Desktop

Connect to your [Jump Desktop](https://jumpdesktop.com) computers from Raycast.

> Unofficial extension, not affiliated with or endorsed by Jump Desktop.

Requires [Jump Desktop for Mac](https://jumpdesktop.com). Install it before using this extension. See [pricing and trial](https://jumpdesktop.com/pricing-plans.html).

## Commands

- **Search Computers**: lists your saved computers, most used first. Pin favorites, or type any host to connect to it.
- **Quick Connect**: connects to `user@host:port`, `vnc://host` or `[2001:db8::1]:5900` from root search. Leave the host empty for a form.

## Online status

A green dot marks computers that are online. This needs [Jump CLI](https://docs.jumpdesktop.com/cli/), signed in with `jump-cli auth viewer login`, and covers computers running Jump Desktop Connect. Without it, the list works the same but shows no dots.

## Setup

Computers are read from `~/Documents/JumpDesktop/Viewer/Servers`. If yours are elsewhere, change **Computers Folder** in the extension's preferences. The extension never writes to these files.

Quick Connect supports RDP and VNC only. Fluid computers must be saved in Jump Desktop first.

## Credits

Ideas from the [Screens](https://www.raycast.com/bendrucker/screens) and [Screen Sharing Recents](https://www.raycast.com/bix/screen-sharing-recents) extensions.
