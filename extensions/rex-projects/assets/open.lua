-- Run with `rex [-S HOST] [-C CLIENT] do open.lua --args '{...}'`.
-- Opens a new tab in a project's session, creating the session if it has none, and shows it
-- in the Rex app. Arguments:
--   path        the project's directory on the server's machine
--   label       the name for a new session
--   session_id  the project's session, if it has one
--   command     typed into the new tab's shell, if set
--   tab         false to only switch to the session, when it exists
--   window_id   a tab to switch to, instead of opening one

local SHELL = "com.superlogical.terminal.shell"
local a = rex.args

local function call(method, args)
  local result, err = rex.call(method, args)
  if result == nil then error(err, 0) end
  return result
end

local session_id, window_id = a.session_id, a.window_id
-- A script may only call into the sessions it is attached to
if session_id then rex.session.attach{ session_id = session_id } end
if window_id then
  call("session.focus_window", { session_id = session_id, window_id = window_id })
elseif session_id == nil or a.tab ~= false then
  local options = { cwd = a.path }
  if type(a.command) == "string" and a.command:find("%S") then options.initial_input = a.command .. "\r" end
  local layout = { block = { flavor = SHELL, options = options } }
  if session_id then
    window_id = call("session.new_window", { session_id = session_id, layout = layout }).window_id
  else
    local made = call("session.create", { label = a.label, initial_windows = { { layout = layout } } })
    session_id, window_id = made.session_id, made.initial_windows[1].window_id
    rex.session.attach{ session_id = session_id }
  end
  call("session.focus_window", { session_id = session_id, window_id = window_id })
end

-- Switching the app's session is a client action, which needs Remote Control turned on in Rex
local ok, err = pcall(rex.client.queue, "session.select", { session_id = session_id, window_id = window_id })
return { session_id = session_id, window_id = window_id, switched = ok, switch_error = not ok and tostring(err) or nil }
