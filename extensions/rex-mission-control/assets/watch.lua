-- Run with `rex [-S HOST] do watch.lua --all`.
-- Prints the server's sessions as one line of JSON, then again each time something in them
-- changes, until it is stopped. Each session has its view and, for every terminal in it, what the
-- terminal's process, title and program_status methods return. The line also has the labels of
-- the server's hosts, and how many terminal reads failed: those keep the last value read, and are
-- tried again shortly.

local TERMINAL = "com.superlogical.terminal"

local order, sessions, hosts = {}, {}, {}
local stale = { list = true, hosts = true, sessions = {}, blocks = {} }
local timer, retry_timer
-- Reads that failed, by block and method, still showing what was read before
local unread = {}
local RETRY_SECONDS = 5
local soon

-- A failed read keeps what was read before, rather than making a status look gone, and is tried again
local function read(session_id, block_id, method, previous)
  local result, err = rex.call("block.method", { session_id = session_id, block_id = block_id, method = method })
  local key = block_id .. " " .. method
  if result == nil and err ~= nil then
    unread[key] = { session_id = session_id, block_id = block_id, method = method }
    return previous
  end
  unread[key] = nil
  return result or {}
end

local function read_block(session_id, block_id, previous)
  previous = previous or {}
  return {
    process = read(session_id, block_id, "process", previous.process),
    title = read(session_id, block_id, "title", previous.title),
    program_status = read(session_id, block_id, "program_status", previous.program_status),
  }
end

-- again: re-read every terminal, keeping what was read before for any read that fails
local function read_session(id, again)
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
          local previous = known[b.block_id]
          blocks[b.block_id] = (previous and not again) and previous or read_block(id, b.block_id, previous)
        end
      end
    end
  end
  sessions[id] = { view = view, blocks = blocks }
  -- Terminals that are gone have nothing left to read
  for key, r in pairs(unread) do
    if r.session_id == id and not blocks[r.block_id] then unread[key] = nil end
  end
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
    for id in pairs(sessions) do changed.sessions[id] = true end
  end
  -- Failed reads are tried again, for sessions that are still there
  for key, r in pairs(unread) do
    if not sessions[r.session_id] then
      unread[key] = nil
    elseif changed.retry then
      local block = changed.blocks[r.block_id] or { session_id = r.session_id, methods = {} }
      block.methods[r.method] = true
      changed.blocks[r.block_id] = block
    end
  end
  if changed.hosts then
    hosts = {}
    for _, host in ipairs((rex.call("hosts.list") or {}).hosts or {}) do table.insert(hosts, host.label) end
  end
  for id in pairs(changed.sessions) do
    if sessions[id] then read_session(id, changed.all) end
  end
  for block_id, b in pairs(changed.blocks) do
    local block = sessions[b.session_id] and sessions[b.session_id].blocks[block_id]
    for method in pairs(block and b.methods or {}) do
      block[method] = read(b.session_id, block_id, method, block[method])
    end
  end
  local out, failed = {}, 0
  for _, id in ipairs(order) do table.insert(out, sessions[id]) end
  for _ in pairs(unread) do failed = failed + 1 end
  print(rex.json.encode({ sessions = out, hosts = hosts, unread = failed }))
  if failed > 0 and not (retry_timer and retry_timer:active()) then
    retry_timer = rex.after(RETRY_SECONDS, function()
      stale.retry = true
      soon()
    end)
  end
end

-- A burst of events is read once, shortly after its first event
function soon()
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
