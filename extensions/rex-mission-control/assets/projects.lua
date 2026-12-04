-- Run with `rex -S HOST do projects.lua --args '{"roots": [...]}'`.
-- Returns the git repos directly inside each root, as paths on the server's own machine.

local TERMINAL = "com.superlogical.terminal"

-- Folders are listed by a terminal, so the server needs one open
local function terminal()
  for _, s in ipairs((rex.call("session.list") or {}).sessions or {}) do
    local view = (rex.session.attach({ session_id = s.session_id }) or {}).view or {}
    for _, window in ipairs(view.windows or {}) do
      for _, layer in ipairs(window.layers or {}) do
        for _, b in ipairs(layer.blocks or {}) do
          if b.creator_name == TERMINAL then return s.session_id, b.block_id end
        end
      end
    end
  end
end

local session_id, block_id = terminal()
if not session_id then error("Open a terminal on this host to list its projects.", 0) end

local function list(args)
  local dir = rex.call("block.method", { session_id = session_id, block_id = block_id, method = "list_dir", args = args })
  return dir and dir.status == "ok" and dir or { entries = {} }
end

local projects = {}
for _, root in ipairs(rex.args.roots or {}) do
  local dir = list({ path = root })
  for _, entry in ipairs(dir.entries or {}) do
    if entry.name:sub(1, 1) ~= "." then
      local path = dir.path .. "/" .. entry.name
      -- A repo has a .git directory; a worktree's .git is a file, so worktrees are left out
      for _, e in ipairs(list({ path = path, prefix = ".git", files = true, limit = 20 }).entries or {}) do
        if e.name == ".git" and not e.file then table.insert(projects, path) end
      end
    end
  end
end
return { projects = projects }
