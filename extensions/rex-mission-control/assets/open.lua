-- Run with `rex [-S HOST] do open.lua --args '{...}'`.
-- Opens a tab or goes to one, then shows it in the Rex app on the Mac this runs from. Arguments:
--   session_id  the session to open in; without one a session is created
--   window_id   a tab to go to, instead of opening one
--   block_id    the pane to focus in that tab, instead of the one it last had focused
--   tab         false to only go to the session
--   path        the new tab's directory, on the server's machine
--   command     typed into the new tab's shell
--   before      the tab to put the new tab in front of, instead of last
--   label       the name for a new session; without one the server picks a name
--   app_label   the label of this Mac's Rex app, to tell it from the other apps a host has

local SHELL = "com.superlogical.terminal.shell"
local a = rex.args

local function call(method, args)
  local result, err = rex.call(method, args)
  if result == nil then error(err, 0) end
  return result
end

local session_id, window_id = a.session_id, a.window_id
-- A script may only call into the sessions it is attached to
if session_id then rex.session.attach({ session_id = session_id }) end
if not window_id and (not session_id or a.tab ~= false) then
  local options = { cwd = a.path }
  if type(a.command) == "string" and a.command:find("%S") then options.initial_input = a.command .. "\r" end
  local layout = { block = { flavor = SHELL, options = options } }
  if session_id then
    window_id = call("session.new_window", { session_id = session_id, layout = layout }).window_id
    if a.before then
      rex.call("session.move_window", { session_id = session_id, window_id = window_id, before_window_id = a.before })
    end
  else
    local made = call("session.create", { label = a.label, initial_windows = { { layout = layout } } })
    session_id, window_id = made.session_id, made.initial_windows[1].window_id
    rex.session.attach({ session_id = session_id })
  end
end
if window_id then call("session.focus_window", { session_id = session_id, window_id = window_id }) end
if a.block_id then rex.call("session.focus_block", { session_id = session_id, block_id = a.block_id }) end

-- A host has every Rex app that shows it as a client: its own and those of other machines. This
-- Mac's is the one that connects from where this script does. Its label settles it when several
-- do, as on a host reached over ssh, or when none does.
local function origin(principal)
  principal = principal or {}
  return (principal.transport or "") .. " " .. ((principal.remote_addr or ""):gsub(":%d+$", ""))
end

local me = origin(call("server.whoami").principal)
local app, best = nil, 0
for _, c in ipairs(call("client.list").clients or {}) do
  if c.info and c.info.kind == "app" and c.connection_state == "connected" then
    local score = (origin(c.principal) == me and 2 or 0) + (a.app_label and c.info.label == a.app_label and 1 or 0)
    if score > best then app, best = c, score end
  end
end

local result = { session_id = session_id, window_id = window_id, app = app ~= nil, switched = false }
if not app then return result end

local function perform(action, args)
  return rex.call("client.perform", { client_id = app.client_id, action = action, args = args })
end

-- Switching is a client action, which needs Remote Control turned on in the app
local target = { session_id = session_id, window_id = window_id }
local done, err = perform("session.select", target)
-- An app with no window open has nowhere to show a session
local refused = not done and tostring(err):find("Remote Control") ~= nil
if not done and not refused and perform("client.window.new") then
  done, err = perform("session.select", target)
end
result.switched = done ~= nil
result.remote_control_off = refused
result.error = not done and tostring(err) or nil
return result
