# Power Management

Use Power Management to set Low Power Mode on your Mac. The menu bar shows the Low Power Mode status.

On supported Macs, **Toggle High Power Mode** changes the mode for the current power source between **High Power** and **Automatic**.

## Add the Power Status widget

The widget requires Raycast 2.16 or later.

1. Open **Manage Widgets** in Raycast.
2. Select **Power Status**.
3. Press **Enter**.

The widget shows the battery charge, the current power source, and the power mode. It shows the adapter wattage when macOS supplies this value.

### Change the widget settings

1. Open the action panel for the widget.
2. Select **Configure Widget**.

You can select a click action, set the refresh interval, or hide details. The refresh interval applies while the widget is visible.

## Use Touch ID

You must have administrator privileges to change power settings. By default, macOS asks for an administrator user name and password.

To use Touch ID, change the `sudo` configuration. This change applies to all uses of `sudo` on the Mac.

### macOS Sonoma (14) and Later

1. Run this command in Terminal.
   ```bash
   sudo cp /etc/pam.d/sudo_local.template /etc/pam.d/sudo_local
   ```
2. Open `/etc/pam.d/sudo_local`.
3. Remove the comment character (`#`) from the start of the `auth` line for `pam_tid.so`.
   ```
   # sudo_local: local config file which survives system update and is included for sudo
   # uncomment following line to enable Touch ID for sudo
   auth       sufficient     pam_tid.so
   ```
4. Save the file.
5. Close the file.

### macOS Ventura (13) and Earlier

1. Open `/etc/pam.d/sudo` in a text editor.
2. Add `auth sufficient pam_tid.so` to the list of `auth` entries as shown.
   ```
   # sudo: auth account password session
   auth       sufficient     pam_tid.so
   auth       sufficient     pam_smartcard.so
   auth       required       pam_opendirectory.so
   account    required       pam_permit.so
   password   required       pam_deny.so
   session    required       pam_permit.so
   ```
3. Save the file.
4. Close the file.

A macOS update can replace `/etc/pam.d/sudo`. If an update removes the `pam_tid.so` entry, do this procedure again.
