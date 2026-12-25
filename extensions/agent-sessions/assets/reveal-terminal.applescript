on run argv
    set targetTTY to item 1 of argv
    if application id "com.apple.Terminal" is not running then return false
    tell application id "com.apple.Terminal"
        repeat with candidateWindow in windows
            repeat with candidateTab in tabs of candidateWindow
                if tty of candidateTab is targetTTY then
                    set selected of candidateTab to true
                    set frontmost of candidateWindow to true
                    activate
                    return true
                end if
            end repeat
        end repeat
    end tell
    return false
end run
