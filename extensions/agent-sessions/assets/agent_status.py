#!/usr/bin/env python3
"""Local session discovery, short response excerpts, and lifecycle recording.

Store short reply and request excerpts, with no full prompts or raw tool payloads.
"""
from contextlib import contextmanager, closing
from dataclasses import dataclass, field
import datetime as dt
import hashlib
import json
import os
import re
from pathlib import Path
import shlex
import shutil
import sqlite3
import stat
import subprocess
import sys
import tempfile
import time
from typing import Callable, Optional
from urllib.parse import quote, unquote, urlparse
from urllib.error import HTTPError
from urllib.request import Request, build_opener, HTTPRedirectHandler, ProxyHandler

MANIFEST_PATH = Path(__file__).with_name("harnesses.json")
HARNESS_METADATA = json.loads(MANIFEST_PATH.read_text())
LABELS = {provider: metadata["label"] for provider, metadata in HARNESS_METADATA.items()}
PRIORITY = {"attention": 0, "error": 1, "working": 2, "completed": 3, "unknown": 4, "idle": 5}
HORIZON = 24 * 3600
STALE = 30 * 60
HOOK_NAME = "raycast-agent-sessions"
TERMINAL_FIELDS = ("terminalUrl", "terminalOrigin")
FILLER = re.compile(
    r"^(?:yes|yep|yeah|no|nope|sure|ok(?:ay)?|done|absolutely|of course|all set|"
    r"got it|will do|sounds good|sure thing|thanks|thank you|hello|hi|you're right|"
    r"that makes sense|summary|update|status|changes|results|next steps|validation|"
    r"here(?:'s| is) (?:the|a) (?:summary|update))$",
    re.IGNORECASE,
)
SENTENCE_BREAK = re.compile(r"(?<=[.!?])\s+(?=[A-Z])")


def home():
    return Path(os.environ.get("AGENT_SESSIONS_HOME", str(Path.home())))


def store():
    return home() / ".local/share/agent-sessions"


def stamp(value):
    if isinstance(value, (int, float)):
        return value / 1000 if value > 1e12 else float(value)
    try:
        parsed = dt.datetime.fromisoformat(str(value).replace("Z", "+00:00"))
        return parsed.replace(tzinfo=dt.timezone.utc).timestamp() if parsed.tzinfo is None else parsed.timestamp()
    except (ValueError, TypeError):
        return 0


@contextmanager
def readonly(path):
    # A closed WAL-mode database may have no sidecars. Some macOS SQLite
    # builds refuse mode=ro in that case because they try to create the SHM.
    # Without a WAL there are no uncheckpointed pages to merge.
    with path.open("rb") as stream:
        wal_mode = stream.read(20)[18:20] == b"\x02\x02"
    suffix = "?mode=ro&immutable=1" if wal_mode and not Path(str(path) + "-wal").exists() else "?mode=ro"
    connection = sqlite3.connect(path.resolve().as_uri() + suffix, uri=True, timeout=1)
    connection.row_factory = sqlite3.Row
    try:
        yield connection
    finally:
        connection.close()


def tail(path, limit=512 * 1024):
    """Read bounded data; ignore a truncated first line and in-progress last line."""
    with path.open("rb") as stream:
        size = stream.seek(0, 2)
        start = max(0, size - limit)
        stream.seek(start)
        if start:
            stream.readline()
        data = stream.read(limit)
    records = []
    for line in data.splitlines():
        try:
            records.append(json.loads(line))
        except (ValueError, UnicodeDecodeError):
            pass
    return records


def one_line(text, limit=170):
    """Extract readable prose, never code or thinking; no external model call."""
    if not isinstance(text, str):
        return ""
    text = re.sub(r"```[\s\S]*?(?:```|$)", "", text)
    text = re.sub(r"<think>[\s\S]*?</think>", "", text)
    text = re.sub(r"!\[[^\]]*\]\([^)]*\)", "", text)
    text = re.sub(r"\[([^\]]+)\]\([^)]*\)", r"\1", text)
    for line in text.splitlines():
        line = line.strip()
        if not line or line.startswith(("#", "|", "::", "<", "http")):
            continue
        line = re.sub(r"^(?:[-*+]\s+|\d+[.)]\s+|>\s*)", "", line)
        line = re.sub(r"[*`]", "", line)
        line = re.sub(r"(?<!\w)_(.+?)_(?!\w)", r"\1", line)
        line = re.sub(r"\s+", " ", line).strip()
        for sentence in SENTENCE_BREAK.split(line):
            opener = re.split(r"\s+[—–]\s+|:\s+", sentence, maxsplit=1)
            if len(opener) == 2 and FILLER.fullmatch(opener[0].replace("’", "'")):
                sentence = opener[1]
            words = sentence.strip(" .!?…:").replace("’", "'")
            if not any(char.isalnum() for char in words) or FILLER.fullmatch(words):
                continue
            return shorten(sentence, limit)
    return ""


def shorten(text, limit):
    if len(text) <= limit:
        return text
    return text[:limit - 1].rsplit(" ", 1)[0] + "…"


def request_text(value):
    """Only called on fields that describe a request to the person."""
    if not isinstance(value, str):
        return ""
    # Keep credential assignments, authorization headers, and known key prefixes
    # out of the short excerpt. Commands and other argument fields aren't copied.
    value = re.sub(r"https?://[^\s)>]+", lambda match: safe_url(match.group()), value[:4000])
    if re.search(
        r"(?i)\b(?:bearer\s+\S+|(?:[\w-]*(?:token|secret|password|api[_ -]?key)[\w-]*)\s*[:=]\s*\S+|"
        r"(?:sk[-_]|cog_|gh[pousr]_)[A-Za-z0-9_-]{8,})",
        value,
    ):
        return ""
    return one_line(value, 140)


def safe_url(value):
    try:
        return urlparse(value).hostname or "[link]"
    except ValueError:
        return "[link]"


def request_question(data):
    questions = data.get("questions")
    if isinstance(questions, list):
        for question in questions:
            if isinstance(question, dict) and (detail := request_text(question.get("question") or question.get("title"))):
                return detail
    return request_text(data.get("question"))


def approval_description(tool, data):
    if tool.lower() == "exitplanmode":
        return "Review the proposed plan"
    for field in ("justification", "description", "reason"):
        if detail := request_text(data.get(field)):
            return detail
    if tool.lower() in ("bash", "exec_command", "run_command"):
        return shell_approval(data.get("command") or data.get("cmd"))
    return {
        "apply_patch": "Apply file changes",
        "edit": "Edit a file",
        "write": "Write a file",
        "read": "Read a file",
    }.get(tool.lower(), "")


def shell_approval(command):
    if isinstance(command, list) and all(isinstance(part, str) for part in command):
        command = " ".join(command)
    if isinstance(command, str):
        normalized = " ".join(command.split())
        if normalized in ("npm test", "pnpm test", "yarn test", "bun test", "cargo test", "go test ./...", "pytest"):
            return "Run the test suite"
    return "Run a shell command"


ATTENTION_REASONS = {
    "approval": "Waiting for your approval",
    "question": "Waiting for your answer",
    "review": "Waiting for your review or input",
}


def attention_fields(requests):
    if not requests:
        return {}
    kind = next(kind for kind in ATTENTION_REASONS if any(request["kind"] == kind for request in requests))
    detail = next((request["detail"] for request in requests if request["kind"] == kind and request.get("detail")), "")
    return {"attentionKind": kind, "pendingCount": len(requests), "attentionDetail": detail}


def tool_arguments(value):
    if isinstance(value, str):
        try:
            value = json.loads(value)
        except (ValueError, RecursionError):
            return {}
    return value if isinstance(value, dict) else {}


def response_fields(records, provider):
    """Keep only visible agent text and evidence of edits from this turn."""
    summary = latest = ""
    files, pending = {}, {}

    def add_file(path):
        if isinstance(path, str) and path and len(files) < 20:
            files[path[:512]] = None

    for record in records:
        text = ""
        kind = record.get("type")
        payload = record.get("payload") or {}
        content = (record.get("message") or {}).get("content", []) if provider == "claude" else []
        if ((provider == "codex" and kind == "event_msg" and payload.get("type") in ("task_started", "user_msg"))
                or (provider == "claude" and kind == "user" and not record.get("isMeta")
                    and (isinstance(content, str) or any(isinstance(c, dict) and c.get("type") == "text" for c in content)))
                or (provider == "antigravity" and kind == "USER_INPUT")):
            summary = latest = ""
            files.clear()
            pending.clear()
            continue
        if provider == "codex":
            event = payload.get("type")
            if kind == "event_msg" and event == "task_complete":
                text = payload.get("last_agent_message", "")
            elif kind == "response_item" and event == "message" and payload.get("role") == "assistant":
                text = "\n".join(c.get("text", "") for c in payload.get("content", []) if c.get("type") in ("output_text", "text"))
            elif kind == "event_msg" and event == "patch_apply_end" and payload.get("success"):
                for path in payload.get("changes") or {}:
                    add_file(path)
            elif kind == "response_item" and event == "custom_tool_call_output":
                output = payload.get("output")
                if isinstance(output, str) and "Success. Updated the following files:" in output:
                    for path in re.findall(r"^[AMD] (.+)$", output, re.MULTILINE):
                        add_file(path)
        elif provider == "claude" and isinstance(content, list):
            blocks = [c for c in content if isinstance(c, dict)]
            if kind == "assistant":
                text = "\n".join(c.get("text", "") for c in blocks if c.get("type") == "text")
                for block in blocks:
                    if block.get("type") == "tool_use" and block.get("id") and block.get("name") in ("Edit", "Write", "MultiEdit", "NotebookEdit"):
                        args = tool_arguments(block.get("input"))
                        pending[block["id"]] = args.get("file_path") or args.get("notebook_path")
            elif kind == "user":
                for block in blocks:
                    if block.get("type") == "tool_result" and not block.get("is_error"):
                        add_file(pending.pop(block.get("tool_use_id"), None))
        elif provider == "antigravity" and kind == "PLANNER_RESPONSE":
            text = record.get("content", "")
            if record.get("status") == "DONE":
                for call in record.get("tool_calls") or []:
                    if isinstance(call, dict) and call.get("name") in ("edit_file", "write_file", "replace_file_content", "multi_replace_file_content"):
                        args = tool_arguments(call.get("args"))
                        add_file(args.get("Path") or args.get("TargetFile"))
        if isinstance(text, str) and text.strip():
            visible = re.sub(r"<think>[\s\S]*?(?:</think>|$)", "", text, flags=re.I).strip()
            if visible:
                latest = shorten(visible, 3000)
                summary = one_line(visible) or summary
    fields = {"summary": summary}
    if latest:
        fields["latestResponse"] = latest
    if files:
        fields["changedFiles"] = list(files)
    return fields


def session(provider, sid, title, cwd, state, reason, updated, evidence="transcript", summary="", parent_session_id=None):
    item = {"id": f"{provider}:{sid}", "sessionId": sid, "provider": provider,
            "providerLabel": LABELS[provider], "title": title or Path(cwd).name or LABELS[provider],
            "cwd": cwd, "status": state, "reason": reason, "updatedAt": updated,
            "evidence": evidence, "summary": summary}
    url_template = HARNESS_METADATA[provider].get("sessionUrl")
    if parent_session_id:
        item.update(parentSessionId=parent_session_id, isSubagent=True)
    if url_template:
        item["openUrl"] = url_template.replace("{id}", quote(parent_session_id or sid, safe=""))
    return item


def question_tool(name):
    return any(part in name.lower() for part in ("askuserquestion", "ask_question", "request_user_input"))


def approval_tool(name):
    return "request_permissions" in name.lower() or name.lower() == "exitplanmode"


def resolved_tool_ids(records, provider):
    result = set()
    for record in records:
        if provider == "codex" and record.get("type") == "response_item":
            payload = record.get("payload", {})
            if payload.get("type") in ("function_call_output", "custom_tool_call_output") and payload.get("call_id"):
                result.add("tool:" + payload["call_id"])
        elif provider == "claude" and record.get("type") == "user":
            content = record.get("message", {}).get("content", [])
            if isinstance(content, list):
                for block in content:
                    if isinstance(block, dict) and block.get("type") == "tool_result" and block.get("tool_use_id"):
                        result.add("tool:" + block["tool_use_id"])
    return sorted(result)


def codex_state(records):
    state, reason, updated = "unknown", "No lifecycle signal in recent log", 0
    pending = {}
    for record in records:
        payload = record.get("payload", {})
        kind = payload.get("type")
        record_time = stamp(record.get("timestamp"))
        if record.get("type") == "event_msg":
            if kind in ("task_started", "user_msg"):
                state, reason = "working", "Working on a turn"
                pending.clear()
            elif kind == "task_complete":
                pending = {key: value for key, value in pending.items() if value["async"]}
                state, reason = ("attention", "Waiting for your answer") if pending else ("completed", "Response ready")
            elif kind in ("turn_aborted", "task_cancelled"):
                state, reason = "idle", "Turn interrupted"
                pending.clear()
            elif kind == "error":
                state, reason = "error", "Agent reported an error"
            else:
                continue
        elif record.get("type") == "response_item":
            if kind in ("function_call", "custom_tool_call") and (question_tool(payload.get("name", "")) or approval_tool(payload.get("name", ""))):
                name = payload.get("name", "")
                kind = "approval" if approval_tool(name) else "question"
                data = tool_arguments(payload.get("arguments") or payload.get("input"))
                pending[payload.get("call_id")] = {
                    "kind": kind, "async": "request_user_input_async" in name,
                    "detail": approval_description(name, data) if kind == "approval" else request_question(data),
                }
                state, reason = "attention", ATTENTION_REASONS[kind]
            elif kind in ("function_call_output", "custom_tool_call_output") and payload.get("call_id") in pending:
                if not pending[payload.get("call_id")]["async"]:
                    pending.pop(payload.get("call_id"))
                state, reason = ("attention", ATTENTION_REASONS[attention_fields(list(pending.values()))["attentionKind"]]) if pending else ("working", "Continuing after your answer")
            elif not pending and state not in ("completed", "idle", "error"):
                state, reason = "working", "Recent agent activity"
        else:
            continue
        updated = max(updated, record_time)
    return state, reason, updated, pending


def codex_database():
    root = Path(os.environ.get("CODEX_HOME", str(home() / ".codex")))
    return max(root.glob("state_*.sqlite"), key=lambda p: p.stat().st_mtime, default=None)


def codex_subagents(session_ids):
    if not session_ids:
        return {}
    try:
        database = codex_database()
        if database is None:
            return {}
        with readonly(database) as connection:
            columns = {row["name"] for row in connection.execute("PRAGMA table_info(threads)")}
            source = "source" if "source" in columns else "NULL"
            thread_source = "thread_source" if "thread_source" in columns else "NULL"
            placeholders = ",".join("?" for _ in session_ids)
            rows = connection.execute(
                f"SELECT id, {source}, {thread_source} FROM threads WHERE id IN ({placeholders})",
                tuple(session_ids),
            )
            parents = {}
            for sid, source, thread_source in rows:
                metadata = tool_arguments(source) if isinstance(source, str) and source.lstrip().startswith("{") else {}
                if thread_source in ("subagent", "guardian_review") or "subagent" in metadata:
                    agent = tool_arguments(metadata.get("subagent"))
                    parents[sid] = tool_arguments(agent.get("thread_spawn")).get("parent_thread_id")
            edges = {row["name"] for row in connection.execute("PRAGMA table_info(thread_spawn_edges)")}
            if {"parent_thread_id", "child_thread_id"} <= edges:
                parents.update(connection.execute(
                    f"SELECT child_thread_id, parent_thread_id FROM thread_spawn_edges WHERE child_thread_id IN ({placeholders})",
                    tuple(session_ids),
                ))
            return parents
    except (OSError, sqlite3.Error):
        return {}


def discover_codex(now, include_ids=None, hidden_ids=None):
    include_ids = include_ids or set()
    hidden_ids = hidden_ids or set()
    database = codex_database()
    if database is None:
        return []
    result = []
    with readonly(database) as connection:
        rows = list(connection.execute(
            "SELECT id,title,cwd,rollout_path,updated_at FROM threads "
            "WHERE archived=0 AND updated_at>? ORDER BY updated_at DESC LIMIT ?",
            (now - HORIZON, 40 + len(hidden_ids))))
        rows = [row for row in rows if row["id"] not in hidden_ids][:40]
        if include_ids:
            placeholders = ",".join("?" for _ in include_ids)
            rows += list(connection.execute(
                f"SELECT id,title,cwd,rollout_path,updated_at FROM threads WHERE id IN ({placeholders})", tuple(include_ids)))
        seen = set()
        for row in rows:
            if row["id"] in seen:
                continue
            seen.add(row["id"])
            path = Path(row["rollout_path"])
            if not path.is_file():
                continue
            records = tail(path)
            state, reason, updated, pending = codex_state(records)
            if updated and updated < now - HORIZON and row["id"] not in include_ids:
                continue
            item = session("codex", row["id"], row["title"], row["cwd"], state, reason, updated or row["updated_at"])
            item.update(response_fields(records, "codex"))
            if state == "completed" and updated:
                item["lastWorkAt"] = updated
            item["resolvedToolIds"] = resolved_tool_ids(records, "codex")
            if state == "attention":
                item.update(attention_fields(list(pending.values())))
            result.append(item)
    return result


def claude_state(records):
    state, reason, updated, cwd, title = "unknown", "No lifecycle signal in recent log", 0, "", ""
    pending = {}
    for record in records:
        cwd = record.get("cwd", cwd)
        kind = record.get("type")
        if kind == "ai-title":
            title = record.get("aiTitle", title)
        if kind == "system" and record.get("subtype") == "turn_duration":
            state, reason = "completed", "Response ready"
            pending.clear()
        elif kind in ("user", "assistant"):
            message = record.get("message", {})
            content = message.get("content", [])
            blocks = content if isinstance(content, list) else []
            if kind == "user":
                results = [block for block in blocks if isinstance(block, dict) and block.get("type") == "tool_result"]
                if not results and not record.get("isMeta"):
                    state, reason = "working", "Working on a turn"
                    pending.clear()
                for block in results:
                    pending.pop(block.get("tool_use_id"), None)
                    if not pending:
                        state, reason = "working", "Tool finished; agent continuing"
            else:
                for block in blocks:
                    if not isinstance(block, dict) or block.get("type") != "tool_use":
                        continue
                    name = block.get("name", "")
                    data = tool_arguments(block.get("input"))
                    if question_tool(name):
                        pending[block.get("id")] = {"kind": "question", "detail": request_question(data)}
                    elif approval_tool(name):
                        pending[block.get("id")] = {"kind": "approval", "detail": approval_description(name, data)}
                if pending:
                    state, reason = "attention", ATTENTION_REASONS[attention_fields(list(pending.values()))["attentionKind"]]
                elif message.get("stop_reason") == "end_turn":
                    state, reason = "completed", "Response ready"
                else:
                    state, reason = "working", "Recent agent activity"
        else:
            continue
        updated = max(updated, stamp(record.get("timestamp")))
    return state, reason, updated, cwd, title, pending


def claude_desktop_sessions():
    result = {}
    root = home() / "Library/Application Support/Claude/claude-code-sessions"
    for path in root.glob("*/*/local_*.json"):
        try:
            data = json.loads(path.read_text())
            sid, local_id = data.get("cliSessionId"), data.get("sessionId", "")
            if sid and re.fullmatch(r"local_[A-Za-z0-9-]{1,64}", local_id):
                result[sid] = {"title": data.get("title", ""), "cwd": data.get("cwd", ""),
                               "openUrl": "claude://code/continue?session=" + quote(local_id, safe="")}
        except (OSError, ValueError, TypeError):
            continue
    return result


def claude_child_id(parent_id, agent_id):
    return f"{parent_id}:{agent_id.removeprefix('agent-')}"


def claude_child_metadata(path):
    try:
        data = json.loads(path.with_suffix(".meta.json").read_text())
        return data if isinstance(data, dict) else {}
    except (OSError, ValueError):
        return {}


def discover_claude(now, include_ids=None, hidden_ids=None):
    include_ids = include_ids or set()
    hidden_ids = hidden_ids or set()
    root = Path(os.environ.get("CLAUDE_CONFIG_DIR", str(home() / ".claude"))) / "projects"
    all_paths = [path for path in root.glob("*/*.jsonl") if path.stem not in hidden_ids]
    recent = sorted((p for p in all_paths if p.stat().st_mtime > now - HORIZON), key=lambda p: p.stat().st_mtime, reverse=True)[:40]
    paths = list(dict.fromkeys(recent + [p for p in all_paths if p.stem in include_ids]))
    result = []
    desktop = claude_desktop_sessions()
    candidates = [(path, path.stem, None) for path in paths]
    for path in root.glob("*/*/subagents/agent-*.jsonl"):
        parent_id = path.parent.parent.name
        sid = claude_child_id(parent_id, path.stem)
        if parent_id in hidden_ids or sid in hidden_ids:
            continue
        try:
            if path.stat().st_mtime > now - HORIZON or sid in include_ids:
                candidates.append((path, sid, parent_id))
        except OSError:
            continue
    for path, sid, parent_id in candidates:
        child = claude_child_metadata(path) if parent_id else {}
        try:
            modified = path.stat().st_mtime
            if child.get("finished") is True:
                # A stopped child can end with a tool result instead of an end_turn message.
                modified = max(modified, path.with_suffix(".meta.json").stat().st_mtime)
                result.append(session("claude", sid, "", "", "completed", "Subagent finished",
                                      modified, parent_session_id=parent_id))
                continue
            records = tail(path)
        except OSError:
            continue
        state, reason, updated, cwd, title, pending = claude_state(records)
        if updated and updated < now - HORIZON and sid not in include_ids:
            continue
        metadata = desktop.get(parent_id or sid, {})
        if parent_id:
            title = one_line(child.get("description")) or child.get("name") or child.get("agentType") or "Claude subagent"
        else:
            title = metadata.get("title") or title
        item = session("claude", sid, title, cwd or metadata.get("cwd", ""), state, reason,
                       updated or modified, parent_session_id=parent_id)
        item.update(response_fields(records, "claude"))
        if state == "completed" and updated:
            item["lastWorkAt"] = updated
        if metadata.get("openUrl"):
            item["openUrl"] = metadata["openUrl"]
        item["resolvedToolIds"] = resolved_tool_ids(records, "claude")
        if state == "attention":
            item.update(attention_fields(list(pending.values())))
        result.append(item)
    return result


def antigravity_state(status, killed=False, not_fully_idle=False):
    value = status.upper() if isinstance(status, str) else ""
    if killed:
        return "idle", "Session closed"
    if any(word in value for word in ("WAITING", "PENDING", "BLOCKED")):
        return "attention", "Waiting for your attention"
    if any(word in value for word in ("RUNNING", "BUSY", "CANCELING")):
        return "working", "Agent is running"
    if "IDLE" in value:
        if not_fully_idle:
            return "working", "Background tasks still running"
        return "completed", "Response ready"
    if "ERROR" in value or "FAILED" in value:
        return "error", "Agent reported an error"
    return "unknown", "Unrecognized Antigravity status"


def workspace_path(value):
    try:
        items = json.loads(value)
        uri = items[0] if isinstance(items, list) and items else ""
        if isinstance(uri, dict):
            uri = uri.get("uri", "")
        return unquote(urlparse(uri).path) if uri.startswith("file:") else uri
    except (ValueError, TypeError, AttributeError):
        return ""


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, request, fp, code, message, headers, new_url):
        return None


def antigravity_attention(entry):
    """Match Antigravity's own needsAttention = waitingSteps.length > 0."""
    if entry.get("killed"):
        return None
    waiting = entry.get("waitingSteps") or []
    if not isinstance(waiting, list):
        raise ValueError("Unknown waiting steps")
    if not waiting:
        return None
    requests = []
    for wrapper in waiting:
        step = wrapper.get("step", {}) if isinstance(wrapper, dict) else {}
        requested = step.get("requestedInteraction") or {}
        if not isinstance(requested, dict):
            raise ValueError("Unknown requested interaction")
        # JSON wire format uses direct oneof keys; some clients use case/value.
        interaction = requested.get("interaction", requested)
        if not isinstance(interaction, dict):
            raise ValueError("Unknown requested interaction")
        names = set(interaction) | {interaction.get("case", "")}
        permission = next((name for name in ("permission", "filePermission", "browserPermission") if name in names), None)
        detail = ""
        if permission:
            kind = "approval"
            data = tool_arguments(interaction.get(permission) or interaction.get("value"))
            resource = tool_arguments(data.get("resource"))
            command = tool_arguments(step.get("runCommand"))
            detail = request_text(data.get("reason")) or request_text(command.get("description"))
            action = resource.get("action")
            if not detail and action in ("execute_url", "download_url") and resource.get("target"):
                domain = safe_url(str(resource.get("target", "")))
                detail = ("Open " if action == "execute_url" else "Download from ") + domain if domain != "[link]" else ""
            if not detail and ("runCommand" in step or action in ("command", "execute_command")):
                detail = shell_approval(command.get("commandLine"))
            if not detail and permission == "filePermission":
                detail = "Allow file access"
            if not detail and permission == "browserPermission":
                detail = "Allow browser access"
        elif "askQuestion" in names:
            kind = "question"
            data = tool_arguments(interaction.get("askQuestion") or interaction.get("value"))
            detail = request_question(data) or request_question(tool_arguments(step.get("askQuestion")))
        else:
            kind = "review"
        requests.append({"kind": kind, "detail": detail})
    return attention_fields(requests)


def antigravity_rpc(metadata, method, payload, timeout=1):
    pid, port = int(metadata["pid"]), int(metadata["httpPort"])
    if pid <= 0 or not 1 <= port <= 65535:
        raise ValueError("Invalid daemon metadata")
    os.kill(pid, 0)
    request = Request(
        f"http://127.0.0.1:{port}/exa.language_server_pb.LanguageServerService/{method}",
        data=json.dumps(payload, separators=(",", ":")).encode(), headers={"Content-Type": "application/json", "Connect-Protocol-Version": "1",
                                                                        "X-Codeium-Csrf-Token": metadata["csrfToken"]})
    opener = build_opener(ProxyHandler({}), NoRedirect())
    with opener.open(request, timeout=timeout) as response:
        raw = response.read(2 * 1024 * 1024 + 1)
    if len(raw) > 2 * 1024 * 1024:
        raise ValueError("Oversized status response")
    result = json.loads(raw)
    if not isinstance(result, dict):
        raise ValueError("Unknown live status response")
    return result


def focus_antigravity(sid, source_app="antigravity"):
    if source_app not in ("antigravity", "antigravity-ide", "antigravity-cli") or not re.fullmatch(r"[A-Za-z0-9_-]{1,128}", sid):
        raise ValueError("Invalid Antigravity session")
    root = home() / ".gemini" / source_app
    unsupported = False
    for path in sorted((root / "daemon").glob("hub_*.json"), key=lambda p: p.stat().st_mtime, reverse=True):
        try:
            metadata = json.loads(path.read_text())
            antigravity_rpc(metadata, "SmartFocusConversation", {"cascadeId": sid}, timeout=3)
            return {"focused": True}
        except (OSError, ValueError, KeyError, TypeError) as error:
            if isinstance(error, HTTPError):
                unsupported |= error.code in (404, 501)
                error.close()
    return {"focused": False, "unsupported": unsupported}


def antigravity_side_question(root, sid, title, parent_title, now):
    path = root / "brain" / sid / ".system_generated/logs/transcript.jsonl"
    try:
        if path.stat().st_mtime < now - HORIZON:
            return None
        records = tail(path)
    except OSError:
        return None
    if not records:
        return None
    last = records[-1]
    updated = stamp(last.get("created_at"))
    if updated < now - HORIZON:
        return None
    answered = (
        last.get("type") == "PLANNER_RESPONSE"
        and last.get("status") == "DONE"
        and last.get("content")
        and not last.get("tool_calls")
    )
    status, reason = (
        ("completed", "Side question answer ready") if answered
        else ("unknown", "Check the side question in Antigravity")
    )
    item = session("antigravity", sid, title, "", status, reason, updated)
    item.update(response_fields(records, "antigravity"))
    item["sourceApp"] = root.name
    item["parentTitle"] = parent_title
    return item


def antigravity_live(root, now, warnings, subagents, side_ids):
    """Read the same loopback status RPC used by the running app.

    The app's local CSRF token is used only in memory, only on loopback, with
    proxies and redirects disabled. No agent is started or sent a message.
    """
    result = []
    paths = sorted((root / "daemon").glob("hub_*.json"), key=lambda p: p.stat().st_mtime, reverse=True)[:4]
    for path in paths:
        try:
            metadata = json.loads(path.read_text())
            try:
                payload = antigravity_rpc(metadata, "GetAllCascadeTrajectories", {})
            except ProcessLookupError:
                continue  # Metadata left behind by a closed app.
            summaries = payload.get("trajectorySummaries")
            if not isinstance(summaries, dict):
                raise ValueError("Unknown live status response")
            side_questions = {}
            for entry in summaries.values():
                annotations = entry.get("annotations") if isinstance(entry, dict) else None
                if not isinstance(annotations, dict):
                    continue
                titles = annotations.get("sideQuestionTitles") or {}
                for sid in annotations.get("sideQuestionCascadeIds") or []:
                    if isinstance(sid, str) and re.fullmatch(r"[A-Za-z0-9_-]{1,128}", sid):
                        title = titles.get(sid) if isinstance(titles, dict) else None
                        side_questions[sid] = (title or "Side question", annotations.get("title") or entry.get("summary", ""))
            side_ids.update(side_questions)
            for sid, entry in summaries.items():
                if not isinstance(sid, str) or not re.fullmatch(r"[A-Za-z0-9_-]{1,128}", sid) or not isinstance(entry, dict):
                    raise ValueError("Unknown conversation summary")
                trajectory = entry.get("trajectoryMetadata") or {}
                if isinstance(trajectory, dict) and trajectory.get("subagentSpec"):
                    subagents[sid] = trajectory.get("parentConversationId") or trajectory.get("rootConversationId") or subagents.get(sid)
                state, reason = antigravity_state(entry.get("status", ""), entry.get("killed", False), entry.get("notFullyIdle", False))
                attention = antigravity_attention(entry)
                if attention:
                    state, reason = "attention", ATTENTION_REASONS[attention["attentionKind"]]
                updated = stamp(entry.get("lastModifiedTime")) or now
                if state in ("idle", "completed") and updated < now - HORIZON:
                    continue
                annotations = entry.get("annotations") or {}
                workspaces = entry.get("workspaces") or []
                if not isinstance(annotations, dict) or not isinstance(workspaces, list) or (workspaces and not isinstance(workspaces[0], dict)):
                    raise ValueError("Unknown live status fields")
                cwd = workspace_path(json.dumps([workspaces[0].get("workspaceFolderAbsoluteUri", "")])) if workspaces else ""
                title = annotations.get("title") or entry.get("summary", "")
                item = session("antigravity", sid, title, cwd, state, reason, updated, "live service")
                parent_id = (trajectory.get("rootConversationId") or trajectory.get("parentConversationId")) if isinstance(trajectory, dict) else None
                parent = summaries.get(parent_id) if isinstance(parent_id, str) and parent_id != sid else None
                if isinstance(parent, dict):
                    parent_annotations = parent.get("annotations") or {}
                    parent_title = parent_annotations.get("title") if isinstance(parent_annotations, dict) else None
                    if isinstance(parent_title, str) and parent_title:
                        item["parentTitle"] = parent_title
                if sid in side_questions:
                    item["title"], item["parentTitle"] = side_questions[sid]
                item["observedAt"] = now
                item["sourceApp"] = root.name
                if attention:
                    item.update(attention)
                result.append(item)
            for sid, (title, parent_title) in side_questions.items():
                if sid not in summaries:
                    item = antigravity_side_question(root, sid, title, parent_title, now)
                    if item:
                        result.append(item)
        except (OSError, ValueError, KeyError, TypeError) as error:
            if isinstance(error, HTTPError):
                error.close()
            warning = "Antigravity: live status unavailable; showing saved session data"
            if warning not in warnings:
                warnings.append(warning)
    return result


def discover_antigravity(now, warnings=None, excluded=None):
    warnings = warnings if warnings is not None else []
    excluded = excluded if excluded is not None else set()
    result = {}
    subagents, side_ids = {}, set()
    for dirname in ("antigravity", "antigravity-ide", "antigravity-cli"):
        root = home() / ".gemini" / dirname
        path = root / "conversation_summaries.db"
        if path.exists():
            try:
                with readonly(path) as connection:
                    columns = {row["name"] for row in connection.execute("PRAGMA table_info(conversation_summaries)")}
                    saved_children = {}
                    if {"parent_conversation_id", "agent_name"} <= columns:
                        saved_children = {row["conversation_id"]: row["parent_conversation_id"] for row in connection.execute(
                            "SELECT conversation_id, parent_conversation_id FROM conversation_summaries "
                            "WHERE parent_conversation_id <> '' AND agent_name <> ''")}
                        subagents.update(saved_children)
                    rows = connection.execute("SELECT conversation_id,title,workspace_uris,status,killed,not_fully_idle,last_modified_time "
                                              "FROM conversation_summaries ORDER BY last_modified_time DESC LIMIT ?",
                                              (40 + len(saved_children),))
                    main_count = 0
                    for row in rows:
                        if row["conversation_id"] not in saved_children:
                            main_count += 1
                            if main_count > 40:
                                continue
                        updated = stamp(row["last_modified_time"])
                        if updated < now - HORIZON or row["killed"]:
                            continue
                        state, reason = antigravity_state(row["status"], not_fully_idle=row["not_fully_idle"])
                        item = session("antigravity", row["conversation_id"], row["title"],
                                       workspace_path(row["workspace_uris"]), state, reason, updated, "local database")
                        item["sourceApp"] = root.name
                        result[item["id"]] = item
            except (OSError, sqlite3.Error):
                warnings.append("Antigravity: saved session data could not be read")
        for item in antigravity_live(root, now, warnings, subagents, side_ids):
            previous = result.get(item["id"], {})
            if item["title"] == LABELS["antigravity"] and previous.get("title"):
                item["title"] = previous["title"]
            item["cwd"] = item["cwd"] or previous.get("cwd", "")
            result[item["id"]] = item
    for sid in subagents.keys() - side_ids:
        item = result.get(f"antigravity:{sid}")
        if item:
            item["isSubagent"] = True
            if isinstance(subagents[sid], str) and subagents[sid] != sid:
                item["parentId"] = f"antigravity:{subagents[sid]}"
        else:
            excluded.add(sid)
    for item in result.values():
        if item["evidence"] == "transcript" or (item.get("isSubagent") and item["status"] in ("completed", "idle")):
            continue
        transcript = home() / ".gemini" / item["sourceApp"] / "brain" / item["sessionId"] / ".system_generated/logs/transcript.jsonl"
        if transcript.is_file():
            item.update(response_fields(tail(transcript), "antigravity"))
    return [item for item in result.values() if item["sessionId"] not in excluded]


def hook_state(provider, event, payload):
    tool = payload.get("tool_name", payload.get("toolCall", {}).get("name", ""))
    if event == "PermissionRequest":
        return "attention", "Approval requested"
    if event == "Notification":
        notification = payload.get("notification_type", "")
        if notification in ("permission_prompt", "elicitation_dialog"):
            return "attention", "Approval or input requested"
        return None
    if event in ("Elicitation",):
        return "attention", "Waiting for your answer"
    if event == "PreToolUse" and question_tool(tool):
        return "attention", "Waiting for your answer"
    if event == "PreToolUse" and approval_tool(tool):
        return "attention", "Waiting for your approval"
    if event == "PostToolUse" and "request_user_input_async" in tool:
        return None  # The call returns before the person answers.
    if event == "Stop":
        if provider == "antigravity":
            if payload.get("terminationReason") == "ERROR":
                return "error", "Agent stopped with an error"
            if payload.get("fullyIdle") is False:
                return "working", "Background tasks still running"
        return "completed", "Response ready"
    if event == "StopFailure":
        return "error", "Agent stopped with an error"
    if event in ("SessionEnd", "Interrupt"):
        return "idle", "Session ended or interrupted"
    if event == "SessionStart":
        return "idle", "Session opened"
    if event in ("UserPromptSubmit", "PreToolUse", "PostToolUse", "PostToolUseFailure", "PreInvocation", "ElicitationResult"):
        return "working", "Agent is working"
    return None


def pending_attention(previous, event, payload, tool):
    """Keep each request until its matching result; parallel work is independent."""
    pending = dict(previous.get("pendingAttention", {}))
    agent_id = payload.get("agent_id") or ""
    tool_id = payload.get("tool_use_id") or payload.get("call_id") or payload.get("toolCall", {}).get("id")
    tool_key = f"tool:{tool_id}" if tool_id else f"tool-name:{tool or 'unknown'}"
    elicitation_key = "elicitation:" + str(payload.get("elicitation_id") or payload.get("mcp_server_name") or "unknown")
    if event in ("SessionEnd", "Interrupt", "StopFailure"):
        return {}
    if event == "UserPromptSubmit":
        pending = {key: value for key, value in pending.items() if value["kind"] == "approval" or value.get("agentId", "") != agent_id}
    elif event == "Stop":
        pending = {key: value for key, value in pending.items() if value.get("async") or value.get("agentId", "") != agent_id}
    elif event == "ElicitationResult":
        pending.pop(elicitation_key, None)
        pending.pop("notification:elicitation_dialog", None)
    elif event in ("PostToolUse", "PostToolUseFailure"):
        if not pending.get(tool_key, {}).get("async"):
            pending.pop(tool_key, None)
        # A notification has no call ID. Resolve only when no identified request
        # exists; identified parallel approvals are never cleared by other tools.
        if not tool_id:
            pending.pop("notification:permission_prompt", None)
    if event == "PermissionRequest" or (event == "PreToolUse" and (question_tool(tool) or approval_tool(tool))):
        kind = "approval" if event == "PermissionRequest" or approval_tool(tool) else "question"
        call = tool_arguments(payload.get("toolCall"))
        data = tool_arguments(payload.get("tool_input") or call.get("arguments"))
        detail = approval_description(tool, data) if kind == "approval" else request_question(data)
        pending[tool_key] = {
            "kind": kind, "async": "request_user_input_async" in tool, "agentId": agent_id,
            "detail": detail or pending.get(tool_key, {}).get("detail", ""),
        }
        pending.pop("notification:permission_prompt", None)
    elif event == "Elicitation":
        pending[elicitation_key] = {"kind": "question", "agentId": agent_id, "detail": request_text(payload.get("message"))}
    elif event == "Notification" and payload.get("notification_type") == "permission_prompt":
        if not any(value["kind"] == "approval" for value in pending.values()):
            pending["notification:permission_prompt"] = {"kind": "approval"}
    elif event == "Notification" and payload.get("notification_type") == "elicitation_dialog":
        if not any(value["kind"] == "question" for value in pending.values()):
            pending["notification:elicitation_dialog"] = {"kind": "question"}
    return pending


def process_fields(pid, *fields):
    try:
        result = subprocess.run(
            ["/bin/ps", "-p", str(pid), "-o", ",".join(field + "=" for field in fields)],
            capture_output=True, text=True, check=True, timeout=0.5,
        )
        return result.stdout.strip()
    except (OSError, subprocess.SubprocessError):
        return ""


def terminal_origin():
    program = os.environ.get("TERM_PROGRAM", "")
    host = {"iTerm.app": "iterm", "Apple_Terminal": "terminal"}.get(program)
    if program == "vscode":
        editor_pid = os.environ.get("VSCODE_PID", "")
        editor = process_fields(int(editor_pid), "comm") if editor_pid.isdecimal() else ""
        if "/Cursor.app/" in editor or Path(editor).name == "Cursor":
            host = "cursor"
        elif "/Visual Studio Code.app/" in editor or Path(editor).name == "Visual Studio Code":
            host = "vscode"
    if not host:
        return {}
    result = {}
    terminal_id = os.environ.get("ITERM_SESSION_ID", "")
    if host == "iterm" and re.fullmatch(r"[A-Za-z0-9:._-]{1,200}", terminal_id):
        result["terminalUrl"] = "iterm2:reveal?sessionid=" + quote(terminal_id, safe="")

    fields = process_fields(os.getpid(), "tty", "pgid").split()
    if len(fields) != 2 or not re.fullmatch(r"ttys[0-9]+", fields[0]) or not fields[1].isdecimal():
        return result
    tty, pid = fields[0], int(fields[1])
    signature = process_fields(pid, "tty", "lstart")
    if not signature.startswith(tty + " "):
        return result
    origin = {"host": host, "tty": "/dev/" + tty, "pid": pid, "signature": signature}
    if os.environ.get("TMUX"):
        pane = os.environ.get("TMUX_PANE", "")
        socket = os.environ["TMUX"].rsplit(",", 2)[0]
        if re.fullmatch(r"%[0-9]+", pane) and Path(socket).is_absolute():
            origin["tmux"] = {"socket": socket, "pane": pane}
    result["terminalOrigin"] = origin
    return result


def run_tmux(socket, *args):
    binary = next((path for path in ("/opt/homebrew/bin/tmux", "/usr/local/bin/tmux", "/usr/bin/tmux") if os.access(path, os.X_OK)), None)
    if not binary:
        raise OSError("tmux executable not found")
    info = Path(socket).stat()
    if not stat.S_ISSOCK(info.st_mode) or info.st_uid != os.getuid():
        raise OSError("Not a tmux socket owned by this user")
    return subprocess.run([binary, "-S", socket, *args], capture_output=True, text=True, check=True, timeout=2).stdout.strip()


def prepare_terminal(item_id):
    """Recheck the hook's terminal before asking Raycast to foreground it."""
    path = store() / "events.sqlite3"
    if not path.exists():
        return {}
    with readonly(path) as connection:
        row = connection.execute("SELECT data FROM events WHERE id=?", (item_id,)).fetchone()
    if not row:
        return {}
    item = json.loads(row["data"])
    origin = item.get("terminalOrigin")
    if not origin:
        return {"url": item["terminalUrl"]} if item.get("terminalUrl") and item["status"] != "idle" else {}
    if process_fields(origin["pid"], "tty", "lstart") != origin["signature"]:
        return {}
    host, tty = origin["host"], origin["tty"]
    if host == "iterm" and not item.get("terminalUrl"):
        return {}
    tmux = origin.get("tmux")
    if tmux:
        socket, pane = tmux["socket"], tmux["pane"]
        try:
            location = run_tmux(socket, "display-message", "-p", "-t", pane, "#{pane_tty} #{session_id}").split()
            if len(location) != 2 or location[0] != tty:
                return {}
            clients = run_tmux(socket, "list-clients", "-t", location[1], "-F", "#{client_tty}").splitlines()
            if len(clients) != 1:
                return {}
            tty = clients[0]
            run_tmux(socket, "select-window", "-t", pane)
            run_tmux(socket, "select-pane", "-t", pane)
        except (OSError, subprocess.SubprocessError):
            return {}
    if host == "iterm" and item.get("terminalUrl"):
        return {"url": item["terminalUrl"]}
    if host == "terminal" and re.fullmatch(r"/dev/ttys[0-9]+", tty):
        return {"tty": tty}
    if host in ("cursor", "vscode"):
        return {"editor": host}
    return {}


def record_hook(provider, payload):
    sid = payload.get("session_id") or payload.get("conversationId")
    event = payload.get("hook_event_name") or payload.get("hookEventName")
    parent_id = None
    if provider == "claude" and sid and payload.get("agent_id"):
        parent_id = sid
        sid = claude_child_id(parent_id, payload["agent_id"])
        event = {"SubagentStart": "UserPromptSubmit", "SubagentStop": "Stop"}.get(event, event)
    state = hook_state(provider, event, payload)
    if not sid or not state:
        return
    folder = store()
    folder.mkdir(parents=True, exist_ok=True, mode=0o700)
    path = folder / "events.sqlite3"
    routing = terminal_origin() if event != "SessionEnd" else {}
    with closing(sqlite3.connect(path, timeout=2)) as connection, connection:
        # Serialize the whole read/modify/write when tool events overlap.
        connection.execute("BEGIN IMMEDIATE")
        connection.execute("CREATE TABLE IF NOT EXISTS events (id TEXT PRIMARY KEY, data TEXT NOT NULL)")
        previous_row = connection.execute("SELECT data FROM events WHERE id=?", (f"{provider}:{sid}",)).fetchone()
        previous = json.loads(previous_row[0]) if previous_row else {}
        tool = payload.get("tool_name", payload.get("toolCall", {}).get("name", ""))
        pending = pending_attention(previous, event, payload, tool)
        fields = attention_fields(list(pending.values()))
        if pending:
            state = ("attention", ATTENTION_REASONS[fields["attentionKind"]])
        item = session(provider, sid, "", payload.get("cwd", ""), *state, time.time(), "lifecycle hook",
                       one_line(payload.get("last_assistant_message", "")), parent_session_id=parent_id)
        if parent_id:
            item["title"] = payload.get("agent_type") or previous.get("title") or "Claude subagent"
        if item["status"] in ("working", "attention", "completed", "error"):
            item["lastWorkAt"] = item["updatedAt"]
        elif previous.get("lastWorkAt"):
            item["lastWorkAt"] = previous["lastWorkAt"]
        item["pendingAttention"] = pending
        item["pendingCount"] = len(pending)
        item.update(fields)
        if event != "SessionEnd":
            if (
                routing.get("terminalUrl")
                and routing["terminalUrl"] == previous.get("terminalUrl")
                and "terminalOrigin" not in routing
                and "terminalOrigin" in previous
            ):
                routing["terminalOrigin"] = previous["terminalOrigin"]
            if not routing and event not in ("SessionStart", "UserPromptSubmit"):
                routing = {key: previous[key] for key in TERMINAL_FIELDS if key in previous}
            item.update(routing)
        # A compact/resume SessionStart must not erase a known active status.
        if event == "SessionStart" and previous:
            if any(item.get(key) != previous.get(key) for key in TERMINAL_FIELDS):
                for key in TERMINAL_FIELDS:
                    previous.pop(key, None)
                    if key in item:
                        previous[key] = item[key]
                connection.execute("UPDATE events SET data=? WHERE id=?", (json.dumps(previous), item["id"]))
            return
        connection.execute("INSERT OR REPLACE INTO events VALUES (?,?)", (item["id"], json.dumps(item)))
    path.chmod(0o600)


def recent_hook_sessions(path, now, warnings):
    hooks = []
    if not path.exists():
        return hooks
    try:
        with readonly(path) as connection:
            for row in connection.execute("SELECT data FROM events"):
                item = json.loads(row["data"])
                if item["updatedAt"] >= now - HORIZON or item["status"] == "attention":
                    hooks.append(item)
    except (OSError, sqlite3.Error, ValueError, KeyError):
        warnings.append("Lifecycle hook data could not be read")
    return hooks


def discover_sessions(now, hooks, warnings, hidden_sessions):
    sessions, excluded = {}, set()
    for provider, harness in local_harnesses().items():
        prefix = f"{provider}:"
        hidden_ids = {key[len(prefix):] for key in hidden_sessions if key.startswith(prefix)}
        try:
            include_ids = {
                item["sessionId"] for item in hooks
                if item["provider"] == provider and (
                    item["status"] == "attention"
                    or (item["status"] == "working" and now - item["updatedAt"] < STALE)
                )
            }
            for item in harness.discover(now, include_ids - hidden_ids, warnings, hidden_ids):
                if item["sessionId"] not in hidden_ids:
                    sessions[item["id"]] = item
        except (OSError, sqlite3.Error, ValueError) as error:
            warnings.append(f"{LABELS[provider]}: {type(error).__name__}: {str(error)[:160]}")
        excluded.update(f"{provider}:{sid}" for sid in hidden_ids)
    return sessions, excluded


def reconcile_tool_results(path, hook, discovered):
    pending = hook.get("pendingAttention", {})
    resolved = set(discovered.get("resolvedToolIds", []))
    remaining = {
        key: value for key, value in pending.items()
        if key not in resolved or value.get("async")
    }
    if len(remaining) == len(pending):
        return

    original = json.dumps(hook)
    hook["pendingAttention"] = remaining
    hook["pendingCount"] = len(remaining)
    if remaining:
        hook.update(attention_fields(list(remaining.values())))
        hook["reason"] = ATTENTION_REASONS[hook["attentionKind"]]
    else:
        for field in ("status", "reason", "updatedAt"):
            hook[field] = discovered[field]
        hook.pop("attentionKind", None)
        hook.pop("attentionDetail", None)

    # Persist the resolved request before it falls out of the transcript tail.
    # The comparison protects a newer hook event written during this refresh.
    try:
        with closing(sqlite3.connect(path, timeout=1)) as connection, connection:
            connection.execute("UPDATE events SET data=? WHERE id=? AND data=?",
                               (json.dumps(hook), hook["id"], original))
    except sqlite3.Error:
        pass


def merge_hook_session(path, hook, discovered):
    if not discovered:
        return hook

    # Keep terminal identity and work timestamps even when discovery wins.
    for field in TERMINAL_FIELDS:
        if field in hook:
            discovered[field] = hook[field]
    last_work = max(discovered.get("lastWorkAt", 0), hook.get("lastWorkAt", 0))
    if last_work:
        discovered["lastWorkAt"] = hook["lastWorkAt"] = last_work

    # Live Antigravity status is authoritative, including when attention clears.
    if discovered["evidence"] == "live service":
        return discovered

    reconcile_tool_results(path, hook, discovered)
    asynchronous = any(value.get("async") for value in hook.get("pendingAttention", {}).values())
    # Newer activity cannot resolve an open request. A final reply can resolve
    # ordinary calls, while asynchronous questions still need a user turn.
    waiting = hook["status"] == "attention" and (discovered["status"] == "working" or asynchronous)
    if discovered["updatedAt"] > hook["updatedAt"] and not waiting:
        return discovered

    hook["title"] = discovered["title"]
    hook["cwd"] = hook["cwd"] or discovered["cwd"]
    hook["summary"] = one_line(hook.get("summary")) or discovered.get("summary", "")
    for field in ("openUrl", "sourceApp", "parentSessionId", "isSubagent", "parentTitle", "parentId", "latestResponse", "changedFiles"):
        if discovered.get(field):
            hook[field] = discovered[field]
    return hook


LINEAR_WORKER_EVENTS = {
    "closing idle agent": True,
    "command queued": False,
    "command execution started": False,
    "worker turn started": False,
    "steer delivering": False,
}


def closed_workbench_subagents(child_ids):
    if not child_ids:
        return set()
    log = home() / "Library/Logs/Linear/local-coding-worker.log"
    latest = {}
    for path in (log.with_suffix(".log.1"), log):
        try:
            records = tail(path, 2 * 1024 * 1024)
        except OSError:
            continue
        for event in records:
            if not isinstance(event, dict):
                continue
            session_id, message = event.get("agentSessionId"), event.get("msg")
            if not isinstance(session_id, str) or session_id not in child_ids or not isinstance(message, str):
                continue
            closed = LINEAR_WORKER_EVENTS.get(message)
            when = stamp(event.get("time"))
            if closed is not None and when and when >= latest.get(session_id, (0, False))[0]:
                latest[session_id] = (when, closed)
    return {session_id for session_id, (_, closed) in latest.items() if closed}


def linear_workbench_sessions():
    worker = home() / ".linear/local-coding-worker"
    database = worker / "database/worker.db"
    origins, child_ids = {}, {}
    if not database.is_file():
        return origins, child_ids

    try:
        workspace_entries = json.loads((worker / "workspaces.json").read_text())["workspaces"]
        workspaces = {entry["organizationId"]: entry["organizationUrlKey"] for entry in workspace_entries}
        with readonly(database) as connection:
            for row in connection.execute("SELECT id, parent_session_id, data FROM sessions"):
                try:
                    session_id = row["id"]
                    if not re.fullmatch(r"[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}", session_id, re.IGNORECASE):
                        continue
                    if row["parent_session_id"]:
                        child_ids[session_id] = row["parent_session_id"]
                    data = json.loads(row["data"])
                    conversation = data["conversation"]
                    local_id = f'{conversation["target"]}:{conversation["conversationId"]}'
                    workspace = workspaces.get(data["organizationId"], "")
                    if re.fullmatch(r"[a-zA-Z0-9_-]+", workspace):
                        origins[local_id] = {
                            "origin": "linear-workbench",
                            "linearSessionId": session_id,
                            "originUrl": f"https://linear.app/{workspace}/workbench/{session_id}",
                        }
                except (KeyError, TypeError, ValueError):
                    continue
    except (OSError, KeyError, TypeError, ValueError, sqlite3.Error):
        pass
    return origins, child_ids


def snapshot(now=None):
    now = now or time.time()
    warnings = []
    path = store() / "events.sqlite3"
    workbench, workbench_children = linear_workbench_sessions()
    closed_workbench = closed_workbench_subagents(workbench_children)
    closed_subagents = {
        local_id for local_id, origin in workbench.items()
        if origin["linearSessionId"] in closed_workbench
    }
    hooks = recent_hook_sessions(path, now, warnings)
    sessions, excluded = discover_sessions(now, hooks, warnings, closed_subagents)
    for item in hooks:
        session_id = item["id"]
        if session_id in excluded or (item.get("parentSessionId") and f'claude:{item["parentSessionId"]}' in excluded):
            continue
        sessions[session_id] = merge_hook_session(path, item, sessions.get(session_id))
    for item in sessions.values():
        origin_id = item["id"]
        if item.get("parentSessionId"):
            parent_id = item["parentSessionId"]
            origin_id = f"claude:{parent_id}"
            item["parentId"] = origin_id
            parent = sessions.get(origin_id, {})
            if parent.get("openUrl"):
                item["openUrl"] = parent["openUrl"]
            if not any(key in item for key in TERMINAL_FIELDS) and any(key in parent for key in TERMINAL_FIELDS):
                item.update({key: parent[key] for key in TERMINAL_FIELDS if key in parent})
                item["terminalSessionId"] = origin_id
        item.update(workbench.get(origin_id, {}))
        if item["evidence"] == "lifecycle hook":
            item["summary"] = one_line(item.get("summary"))
        # Inactivity isn't an approval signal. Expose uncertainty explicitly.
        if item["status"] == "working" and now - item.get("observedAt", item["updatedAt"]) > STALE:
            item["status"] = "unknown"
            item["reason"] = "Last signal over 30 minutes ago; check the agent"
    visible = [
        item for item in sessions.values()
        if (not item.get("isSubagent") or item["status"] in ("working", "attention", "error"))
        and (item["status"] == "attention" or item["updatedAt"] >= now - HORIZON
             or (item["status"] == "working" and item.get("observedAt")))
    ]
    finished = [item for item in visible if item["status"] in ("completed", "idle")]
    codex_parents = codex_subagents({item["sessionId"] for item in visible if item["provider"] == "codex"})
    for sid, parent in codex_parents.items():
        if isinstance(parent, str) and parent:
            sessions[f"codex:{sid}"]["parentId"] = f"codex:{parent}"
    finished_workbench = {
        item["linearSessionId"] for item in finished if item.get("linearSessionId") in workbench_children
    }
    hidden = {item["id"] for item in finished if item["provider"] == "codex" and item["sessionId"] in codex_parents}
    hidden.update(item["id"] for item in finished if item.get("linearSessionId") in finished_workbench)
    ordered = sorted(
        (item for item in visible if item["id"] not in hidden),
        key=lambda x: (PRIORITY[x["status"]], -x["updatedAt"]),
    )
    return {"sessions": ordered, "warnings": warnings, "checkedAt": now,
            "hiddenWorkbenchSessionIds": sorted(closed_workbench | finished_workbench),
            "workbenchParents": workbench_children,
            "hooksInstalled": (store() / "agent_status.py").exists()}


def atomic_json(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    descriptor, temporary = tempfile.mkstemp(dir=path.parent, prefix=".agent-sessions-")
    try:
        with os.fdopen(descriptor, "w") as stream:
            json.dump(data, stream, indent=2)
            stream.write("\n")
        os.replace(temporary, path)
    finally:
        if os.path.exists(temporary):
            os.unlink(temporary)


@dataclass(frozen=True)
class LocalHarness:
    # discover(now, active_hook_ids, warnings, hidden_ids) may add to hidden_ids.
    discover: Callable
    hook_path: Optional[Path] = None
    hook_events: tuple = ()
    named_hook_group: str = ""
    wrapped_events: tuple = ()
    matchers: dict = field(default_factory=dict)
    replies: dict = field(default_factory=dict)


def local_harnesses():
    common_events = (
        "SessionStart", "UserPromptSubmit", "PreToolUse", "PermissionRequest",
        "PostToolUse", "Stop", "SessionEnd", "Interrupt",
    )
    return {
        "codex": LocalHarness(
            discover=lambda now, ids, _warnings, hidden: discover_codex(now, ids, hidden),
            hook_path=Path(os.environ.get("CODEX_HOME", str(home() / ".codex"))) / "hooks.json",
            hook_events=common_events,
        ),
        "claude": LocalHarness(
            discover=lambda now, ids, _warnings, hidden: discover_claude(now, ids, hidden),
            hook_path=Path(os.environ.get("CLAUDE_CONFIG_DIR", str(home() / ".claude"))) / "settings.json",
            hook_events=common_events + (
                "Notification", "PostToolUseFailure", "StopFailure", "Elicitation", "ElicitationResult",
                "SubagentStart", "SubagentStop",
            ),
            matchers={"Notification": "permission_prompt|elicitation_dialog"},
        ),
        "antigravity": LocalHarness(
            discover=lambda now, _ids, warnings, hidden: discover_antigravity(now, warnings, hidden),
            hook_path=home() / ".gemini/config/hooks.json",
            hook_events=("SessionStart", "PreInvocation", "PreToolUse", "PostToolUse", "Stop"),
            named_hook_group=HOOK_NAME,
            wrapped_events=("PreToolUse", "PostToolUse"),
            replies={"PreToolUse": {"decision": "allow"}, "Stop": {"decision": "stop"}},
        ),
    }


def configure_hooks(install=True):
    folder = store()
    folder.mkdir(parents=True, exist_ok=True, mode=0o700)
    script = folder / "agent_status.py"
    manifest = folder / MANIFEST_PATH.name
    if install and Path(__file__).resolve() != script.resolve():
        atomic_json(manifest, HARNESS_METADATA)
        shutil.copy2(__file__, script)
    for provider, harness in local_harnesses().items():
        path = harness.hook_path
        if path is None:
            continue
        # Replace the actual settings file, preserving any dotfiles symlink.
        path = path.resolve()
        if not install and not path.exists():
            continue
        data = json.loads(path.read_text()) if path.exists() else {}
        original = json.dumps(data, sort_keys=True)
        handler = {"type": "command", "command": f"{shlex.quote(sys.executable)} {shlex.quote(str(script))} hook {provider}", "timeout": 3}
        if harness.named_hook_group:
            data.pop(harness.named_hook_group, None)
            if install:
                data[harness.named_hook_group] = {
                    event: [{"hooks": [handler]}] if event in harness.wrapped_events else [handler]
                    for event in harness.hook_events
                }
        else:
            if not install and "hooks" not in data:
                continue
            hooks = data.setdefault("hooks", {})
            for event in list(hooks):
                if not hooks[event]:
                    continue
                kept = []
                for group in hooks[event]:
                    remaining = [h for h in group.get("hooks", []) if str(script) not in h.get("command", "")]
                    if len(remaining) == len(group.get("hooks", [])):
                        kept.append(group)
                    elif remaining:
                        kept.append({**group, "hooks": remaining})
                if kept:
                    hooks[event] = kept
                else:
                    del hooks[event]
            if install:
                for event in harness.hook_events:
                    group = {"hooks": [handler]}
                    if event in harness.matchers:
                        group["matcher"] = harness.matchers[event]
                    hooks.setdefault(event, []).append(group)
        if json.dumps(data, sort_keys=True) != original:
            if path.exists():
                digest = hashlib.sha256(path.read_bytes()).hexdigest()[:12]
                backup = folder / "backups" / f"{provider}-{digest}.json"
                backup.parent.mkdir(exist_ok=True)
                if not backup.exists():
                    shutil.copy2(path, backup)
            atomic_json(path, data)
        print(f"{'Installed' if install else 'Removed'} {LABELS[provider]} hooks: {path}")
    if install:
        print("Restart agent sessions. In Codex, review and trust the new hooks in /hooks.")
    else:
        script.unlink(missing_ok=True)
        manifest.unlink(missing_ok=True)


def main():
    command = sys.argv[1] if len(sys.argv) > 1 else "snapshot"
    if command == "snapshot":
        print(json.dumps(snapshot(), ensure_ascii=False))
    elif command in ("install", "uninstall"):
        configure_hooks(command == "install")
    elif command == "focus-antigravity":
        print(json.dumps(focus_antigravity(sys.argv[2], sys.argv[3] if len(sys.argv) > 3 else "antigravity")))
    elif command == "prepare-terminal":
        print(json.dumps(prepare_terminal(sys.argv[2])))
    elif command == "hook":
        provider = sys.argv[2]
        payload = {}
        try:
            payload = json.load(sys.stdin)
            record_hook(provider, payload)
        except Exception:
            pass  # Monitoring must never block an agent.
        event = payload.get("hookEventName") or payload.get("hook_event_name")
        harness = local_harnesses().get(provider)
        reply = harness.replies.get(event, {}) if harness else {}
        print(json.dumps(reply, separators=(",", ":")))
    else:
        raise SystemExit("Usage: agent_status.py snapshot|install|uninstall|hook <provider>")


if __name__ == "__main__":
    main()
