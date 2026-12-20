-- Run with `rex [-S HOST] do watch.lua --all`.
-- Prints the server's sessions as one line of JSON, then again each time something in them
-- changes, until it is stopped. Each session has its view and, for every terminal in it, what the
-- terminal's process, title and program_status methods return. The line also has the labels of
-- the server's hosts.

local TERMINAL = "com.superlogical.terminal"

local order, sessions, hosts = {}, {}, {}
local stale = { list = true, hosts = true, sessions = {}, blocks = {} }
local timer

local function read(session_id, block_id, method)
  return rex.call("block.method", { session_id = session_id, block_id = block_id, method = method }) or {}
end

local function read_session(id)
  -- A script may only call into the sessions it is attached to, and attaching returns the view
  local view
  if sessions[id] then
    view = rex.call("session.view", { session_id = id })
  else
    view = (rex.session.attach({ session_id = id }) or {}).view
  end
  -- A session that is gone by now also announces it with session_destroyed
  if not view then
    sessions[id] = nil
    return
  end
  local known, blocks = sessions[id] and sessions[id].blocks or {}, {}
  for _, window in ipairs(view.windows or {}) do
    for _, layer in ipairs(window.layers or {}) do
      for _, b in ipairs(layer.blocks or {}) do
        if b.creator_name == TERMINAL then
          blocks[b.block_id] = known[b.block_id] or {
            process = read(id, b.block_id, "process"),
            title = read(id, b.block_id, "title"),
            program_status = read(id, b.block_id, "program_status"),
          }
        end
      end
    end
  end
  sessions[id] = { view = view, blocks = blocks }
end

local function read_list()
  local listed = rex.call("session.list")
  if not listed then return false end
  local gone = sessions
  order, sessions = {}, {}
  for _, s in ipairs(listed.sessions or {}) do
    table.insert(order, s.session_id)
    sessions[s.session_id] = gone[s.session_id]
    if not sessions[s.session_id] then read_session(s.session_id) end
  end
  return true
end

local function flush()
  local changed = stale
  stale = { sessions = {}, blocks = {} }
  -- Without the list there is nothing true to print; the next round does all of this again
  if changed.list and not read_list() then
    stale = changed
    return
  end
  if changed.all then
    for id, session in pairs(sessions) do
      session.blocks = {}
      changed.sessions[id] = true
    end
  end
  if changed.hosts then
    hosts = {}
    for _, host in ipairs((rex.call("hosts.list") or {}).hosts or {}) do table.insert(hosts, host.label) end
  end
  for id in pairs(changed.sessions) do
    if sessions[id] then read_session(id) end
  end
  for block_id, b in pairs(changed.blocks) do
    local block = sessions[b.session_id] and sessions[b.session_id].blocks[block_id]
    for method in pairs(block and b.methods or {}) do
      block[method] = read(b.session_id, block_id, method)
    end
  end
  local out = {}
  for _, id in ipairs(order) do table.insert(out, sessions[id]) end
  print(rex.json.encode({ sessions = out, hosts = hosts }))
end

-- A burst of events is read once, shortly after its first event
local function soon()
  if not (timer and timer:active()) then timer = rex.after(0.1, flush) end
end

for _, event in ipairs({ "session_created", "session_destroyed", "session_moved" }) do
  rex.on(event, function()
    stale.list = true
    soon()
  end)
end

for _, event in ipairs({ "session_view_changed", "session_label_changed", "window_label_changed" }) do
  rex.on(event, function(ctx)
    stale.sessions[ctx.session_id] = true
    soon()
  end)
end

rex.on("hosts_changed", function()
  stale.hosts = true
  soon()
end)

-- Everything is read again once a minute, and when the server says it dropped events. The line
-- this prints each minute also tells whoever reads them that the connection is alive.
local function all()
  stale.all, stale.list, stale.hosts = true, true, true
  soon()
end
rex.on("client_script_events_dropped", all)
rex.every(60, all)

-- What a terminal event makes stale. An event this script doesn't know, such as one a newer Rex
-- adds, re-reads all three.
local READS = { "process", "title", "program_status" }
local METHODS = {
  process_changed = { "process" },
  title_changed = { "title" },
  program_status_changed = { "program_status" },
  program_status_removed = { "program_status" },
}
rex.on("block_event", function(ctx, ev)
  if ev.creator_name ~= TERMINAL then return end
  local block = stale.blocks[ctx.block_id] or { session_id = ctx.session_id, methods = {} }
  for _, method in ipairs(METHODS[ev.name] or READS) do block.methods[method] = true end
  stale.blocks[ctx.block_id] = block
  soon()
end)

flush()
