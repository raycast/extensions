-- Run with `rex do scrollback.lua --json --args '{"max_bytes": N}'`.
-- Returns every terminal pane of the server's sessions with the newest max_bytes of its screen and
-- scrollback as plain text, for searching what was typed and printed.

local TERMINAL = "com.superlogical.terminal"
local max_bytes = rex.args.max_bytes or 262144

local function read(session_id, block_id, method, args)
  return rex.call("block.method", { session_id = session_id, block_id = block_id, method = method, args = args })
end

local function text(session_id, block_id)
  local first = read(session_id, block_id, "format", { format = "text", trim = true, unwrap = true, max_bytes = max_bytes })
  if not first then return end
  -- A reply with an id holds only the oldest part of a long scrollback: read the newest part instead.
  -- max_bytes counts the JSON-escaped text, up to twice the raw bytes that offset counts.
  if first.id and first.total and first.total > max_bytes then
    local tail = read(session_id, block_id, "blob_read", {
      id = first.id,
      offset = first.total - math.floor(max_bytes / 2),
      max_bytes = max_bytes,
    })
    if tail and type(tail.data) == "string" then
      -- The cut can land in the middle of a line
      return (tail.data:gsub("^[^\n]*\n", "", 1))
    end
  end
  return first.content
end

local panes = {}
for _, s in ipairs((rex.call("session.list") or {}).sessions or {}) do
  -- A script may only call into the sessions it is attached to, and attaching returns the view.
  -- A session that closed since it was listed is skipped.
  local view = (rex.session.attach({ session_id = s.session_id }) or {}).view
  for index, window in ipairs(view and view.windows or {}) do
    for _, layer in ipairs(window.layers or {}) do
      for _, b in ipairs(layer.blocks or {}) do
        local content = b.creator_name == TERMINAL and text(s.session_id, b.block_id)
        if content then
          table.insert(panes, {
            session_id = s.session_id,
            session = view.label or s.label or "",
            window_id = window.window_id,
            tab = index,
            block_id = b.block_id,
            text = content,
          })
        end
      end
    end
  end
end
return { panes = panes }
