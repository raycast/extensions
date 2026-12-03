-- Run with `rex [-S HOST] do sessions.lua`.
-- Returns every session with its tabs. Each tab has its title, the folder and program of its
-- focused terminal, and the most pressing status any of its programs reported.

local TERMINAL = "com.superlogical.terminal"
-- Most pressing first; a state Rex doesn't know counts as idle
local RANK = { blocked = 1, error = 2, working = 3, done = 4, idle = 5 }

local function call(method, args)
  local result, err = rex.call(method, args or {})
  if result == nil then error(err, 0) end
  return result
end

local function str(v) return type(v) == "string" and v ~= "" and v or nil end

local function block_ids(node, out)
  if type(node) ~= "table" then return out end
  if node.block_id then table.insert(out, node.block_id) end
  if node.split then
    block_ids(node.split.before, out)
    block_ids(node.split.after, out)
  end
  return out
end

local result = {}
for _, s in ipairs(call("session.list").sessions or {}) do
  -- A script may only call into the sessions it is attached to
  rex.session.attach{ session_id = s.session_id }
  local view = call("session.view", { session_id = s.session_id })

  local terminals = {}
  for _, b in ipairs(call("session.list_blocks", { session_id = s.session_id }).blocks or {}) do
    if b.creator_name == TERMINAL then terminals[b.block_id] = true end
  end
  local function method(block_id, name)
    local ok, r = pcall(call, "block.method", { session_id = s.session_id, block_id = block_id, method = name })
    return ok and type(r) == "table" and r or {}
  end

  local tabs = {}
  for _, w in ipairs(view.windows or {}) do
    local ids = {}
    for _, layer in ipairs(w.layers or {}) do block_ids(layer.layout, ids) end

    local tab = { window_id = w.window_id, active = w.window_id == view.active_window_id, panes = #ids }
    -- Rex names unlabelled tabs "Window 1a2b3c4d"; those take the terminal's title instead
    tab.label = not (w.label or ""):match("^Window %x+$") and str(w.label) or nil

    for _, id in ipairs(ids) do
      if terminals[id] then
        if id == w.focused_block_id or tab.cwd == nil then
          local fg = method(id, "process").foreground
          fg = type(fg) == "table" and fg or {}
          tab.cwd, tab.program = str(fg.cwd), str(fg.argv0) or str(fg.name)
          -- Programs put spinners and status glyphs in front of their titles
          local title = (method(id, "title").title or ""):gsub("^[^%w%(%[]+", ""):gsub("^%- ", "")
          tab.title = str(title)
        end
        for _, r in ipairs(method(id, "program_status").records or {}) do
          local state = RANK[r.state] and r.state or "idle"
          if state ~= "idle" and (tab.state == nil or RANK[state] < RANK[tab.state]) then
            tab.state, tab.kind, tab.app, tab.msg = state, str(r.kind), str(r.effective_app), str(r.msg)
            tab.updated_at = str(r.updated_at)
          end
        end
      end
    end
    table.insert(tabs, tab)
  end
  table.insert(result, { session_id = s.session_id, label = s.label, active_window_id = view.active_window_id, tabs = tabs })
end
return result
