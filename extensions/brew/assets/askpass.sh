#!/bin/sh

# Tell the extension a password was actually asked for. The dialog takes focus
# from Raycast, so a success toast shown afterward can land in a window the
# user has left; the caller checks this file to decide how to report success.
if [ -n "$BREW_ASKPASS_MARKER" ]; then touch "$BREW_ASKPASS_MARKER"; fi

# The extension removes this file when the run ends or is canceled. Killing the
# shell that started sudo leaves sudo waiting on this dialog, and a password
# typed then would still run the command.
canceled() { [ -n "$BREW_ASKPASS_LEASE" ] && [ ! -e "$BREW_ASKPASS_LEASE" ]; }

if canceled; then exit 1; fi

PASSWORD=$(
osascript -e 'text returned of (display dialog "Enter login password:" default answer "" with hidden answer with icon file "System:Library:Frameworks:SecurityInterface.framework:Versions:A:Resources:Lock_Locked State@2x.png" with title "brew")' &
DIALOG=$!
if [ -n "$BREW_ASKPASS_LEASE" ]; then
    while kill -0 "$DIALOG" 2>/dev/null; do
        if canceled; then kill "$DIALOG"; break; fi
        sleep 0.2
    done
fi
wait "$DIALOG"
)

# No output at all, which sudo takes as "no password", not as a wrong one.
if canceled; then exit 1; fi

BUNDLE_IDENTIFIER=$HOMEBREW_BROWSER
if [ -n "$BUNDLE_IDENTIFIER" ] ; then
    open -b "$BUNDLE_IDENTIFIER"
fi

# Not echo: /bin/sh's would rewrite backslashes in the password.
printf '%s\n' "$PASSWORD"
