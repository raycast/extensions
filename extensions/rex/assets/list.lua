-- Run with `rex [-S HOST] do list.lua --args '{"roots": [...], "scan": true}'`.
-- Returns the server's sessions with the working directories of their terminals, and, when
-- scan is set, the git repos directly inside each root, listed on the server's own machine.

local TERMINAL = "com.superlogical.terminal"

local function call(method, args)
  local result, err = rex.call(method, args or {})
  if result == nil then error(err, 0) end
  return result
end

local sessions, probe = {}, nil
for _, s in ipairs(call("session.list").sessions or {}) do
  -- A script may only call into the sessions it is attached to
  rex.session.attach{ session_id = s.session_id }
  local cwds = {}
  for _, b in ipairs(call("session.list_blocks", { session_id = s.session_id }).blocks or {}) do
    if b.creator_name == TERMINAL then
      probe = probe or { session_id = s.session_id, block_id = b.block_id }
      local ok, p = pcall(call, "block.method", { session_id = s.session_id, block_id = b.block_id, method = "process" })
      local cwd = ok and type(p) == "table" and type(p.foreground) == "table" and p.foreground.cwd
      if type(cwd) == "string" and cwd ~= "" then table.insert(cwds, cwd) end
    end
  end
  table.insert(sessions, { session_id = s.session_id, label = s.label, cwds = cwds })
end

local result = { sessions = sessions }
if not rex.args.scan then return result end

-- list_dir is a terminal method, so scanning needs one terminal on the server
if probe == nil then
  result.scan_error = "no terminal open on this server"
  return result
end

local function list(path, extra)
  local args = { path = path }
  for k, v in pairs(extra or {}) do args[k] = v end
  local ok, r = pcall(call, "block.method", {
    session_id = probe.session_id, block_id = probe.block_id, method = "list_dir", args = args,
  })
  if ok and type(r) == "table" and r.status == "ok" then return r end
end

local projects = {}
for _, root in ipairs(rex.args.roots or {}) do
  local dir = list(root)
  for _, entry in ipairs(dir and dir.entries or {}) do
    if entry.name:sub(1, 1) ~= "." then
      local path = dir.path .. "/" .. entry.name
      -- A repo has a .git directory; a worktree's .git is a file, so worktrees are left out
      local git = list(path, { prefix = ".git", files = true, limit = 20 })
      for _, e in ipairs(git and git.entries or {}) do
        if e.name == ".git" and not e.file then table.insert(projects, path) end
      end
    end
  end
end
result.projects = projects
return result
