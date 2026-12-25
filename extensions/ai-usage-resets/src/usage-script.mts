// Bundled as source by ray build. All executable paths are passed separately via the environment.
export const usageScript = String.raw`# Reads only the built-in /usage screen. Never answer setup, trust or login prompts.
log_user 0
set timeout 6
set env(DISABLE_AUTOUPDATER) 1
set env(DISABLE_TELEMETRY) 1
set env(CLAUDE_CODE_DISABLE_TERMINAL_TITLE) 1
set env(TZ) Asia/Shanghai
set env(LANG) en_US.UTF-8
set env(TERM) xterm-256color
set stty_init "rows 68 columns 140"
set base [file join $env(HOME) "Library" "Application Support" "Reset Countdown" "Claude Usage"]
if {[pwd] ne $base || [exec /bin/ls -A] ne ""} { exit 2 }
spawn -noecho $env(USAGE_CLAUDE_BINARY) --safe-mode --ax-screen-reader --tools ""
match_max 160000
set ready 0
expect {
  -exact "Restart without --safe-mode" {set ready 1}
  -re {(?i)trust this folder|log in|sign in|select a theme} {}
  timeout {}
  eof {}
}
set capture ""
if {$ready} {
  after 1100
  send -- "/usage"
  after 400
  send -- "\r"
  set timeout 10
  expect {
    -re {.+} {
      append capture $expect_out(0,string)
      if {[string length $capture] < 240000 && ![regexp {Current week \(Fable\).*Resets .*Usage credits} $capture]} {
        exp_continue -continue_timer
      }
    }
    timeout {}
    eof {}
  }
}
catch {exec /bin/kill -TERM [exp_pid]}
catch close
catch wait
# Send only meter labels, percentages and reset dates to the extension.
regsub -all {\x1b\[[0-9;?:>]*[a-zA-Z@~]} $capture "" clean
regsub -all {[^\x20-\x7e\n]} $clean " " clean
regsub -all {[ \t]+} $clean " " clean
foreach line [split $clean "\n"] {
  # Every plan heading is a boundary, including unrecognized models. Never
  # attribute their following percentages to the previous supported window.
  if {[regexp -nocase {Current (session|week[^\r\n]*|month[^\r\n]*)} $line heading]} {
    set heading [string trim $heading]
    if {[regexp -nocase {^Current (session|week \((all models|Fable)\))$} $heading]} {
      puts $heading
    } else {
      puts "Current other"
    }
  } elseif {[regexp -nocase {[0-9]{1,3}% used|Resets [A-Za-z0-9:, ]+\(Asia/Shanghai\)} $line item]} {
    puts $item
  }
}
if {!$ready} {exit 3}
if {![regexp {Current session|Current week} $clean]} {
  if {[regexp -nocase {rate.limit|too many requests|429} $clean]} {exit 6}
  if {[regexp -nocase {network|timed out|ETIMEDOUT|ECONN|fetch failed} $clean]} {exit 7}
  if {[regexp -nocase {not signed in|login required|authentication|not logged in|401|sign in} $clean]} {exit 8}
  if {[regexp -nocase {Settings .*Usage|Total cost} $clean]} {exit 9}
  if {[regexp -nocase {you: .usage} $clean]} {exit 10}
  if {[regexp -nocase {.usage} $clean]} {exit 11}
  exit 4
}
if {![regexp {Resets } $clean]} {exit 5}
exit 0
`;
