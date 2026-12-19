#!/bin/sh

# Tell the extension a password was actually asked for. The dialog takes focus
# from Raycast, so a success toast shown afterward can land in a window the
# user has left; the caller checks this file to decide how to report success.
if [ -n "$BREW_ASKPASS_MARKER" ]; then touch "$BREW_ASKPASS_MARKER"; fi

PASSWORD=$(osascript -e 'text returned of (display dialog "Enter login password:" default answer "" with hidden answer with icon file "System:Library:Frameworks:SecurityInterface.framework:Versions:A:Resources:Lock_Locked State@2x.png" with title "brew")')

BUNDLE_IDENTIFIER=$HOMEBREW_BROWSER
if [ -n "$BUNDLE_IDENTIFIER" ] ; then
    open -b "$BUNDLE_IDENTIFIER"
fi

# Not echo: /bin/sh's would rewrite backslashes in the password.
printf '%s\n' "$PASSWORD"
