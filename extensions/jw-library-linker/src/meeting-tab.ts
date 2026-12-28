// The dated finder link can leave the macOS Meetings tab blank until relaunch.
// Select the native tab instead. Avoid traversing the article's web content.
export const SELECT_MEETINGS_TAB = `
tell application "JW Library" to activate
tell application "System Events"
  repeat 30 times
    tell process "JW Library"
      try
        set tabBar to group 2 of group 1 of group 1 of group 7 of group 1 of group 1 of window 1
        set meetingTab to radio button 4 of tabBar
        if subrole of meetingTab is "AXTabButton" and description of meetingTab is in {"Meetings", "Zusammenkünfte"} then
          click meetingTab
          delay 0.25
          if value of meetingTab is 1 then return
        end if
      end try
    end tell
    delay 0.1
  end repeat
end tell
error "Could not select the Meetings tab."
`;
