# Lid Light

Control the illuminated Apple logo on a MacBook Pro with PROLED XDR Display. All commands live in Raycast. A background Swift worker keeps effects running after you dismiss the command and stops when Raycast quits.

- **Control Lid Light** shows whether the logo is on and its current glow. Adjust brightness, choose Steady, Breathe, Pulse, Heartbeat, or Sound, and play a Morse message once or on a loop.
- **Follow Display Brightness** uses macOS's native logo brightness curve by default. The brightness percentage and effects still scale the logo's output. Turn following off to control the logo independently of the display. The closed-lid light mode uses independent brightness while the lid is closed.
- **Toggle Lid Light** flips the current setting from Raycast search. It can also be assigned a Raycast hotkey.
- **Battery Indicator** maps brightness to the battery charge. **Charging Light** breathes while the Mac charges.
- **Lit with Lid Closed** can keep the Mac awake while it is plugged in. **Stop Helper** stops the effects and returns the logo to its normal brightness.
- **Resume with Raycast** opens the Restore Lid Light command’s Raycast preferences, where you can enable or disable background refresh. Enabling refresh restores the saved lighting while Raycast runs. **Stop Helper** suspends automatic restore for the current Raycast session.
- **Sound** uses macOS system audio capture, with permission, to read the current loudness. The helper does not save audio.

If LogoLight is running, choose **Quit LogoLight and Take Control** in the control command. Both apps control the same LED.

## Native hardware control

The helper uses CoreBrightness’s private LED controls. Compatibility may change with macOS updates. It communicates over a Unix socket in a directory accessible only to the current user. When direct on/off control is unavailable on supported hardware, the helper can invoke Apple’s documented switch with a macOS administrator prompt.

The native controller and effects are based on [LogoLight by Ark0N](https://github.com/Ark0N/LogoLight/tree/1495f1d61b218242e429d03d8645c3274f4a098c), under the [MIT License](LICENSE).
