from concurrent.futures import ThreadPoolExecutor
import contextlib
import importlib.util
import io
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import sqlite3
import subprocess
import sys
import tempfile
import threading
import time
import unittest
from unittest.mock import patch

SPEC = importlib.util.spec_from_file_location("agent_status", Path(__file__).parents[1] / "assets/agent_status.py")
status = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(status)


def codex(kind, **payload):
    return {"type": "event_msg", "timestamp": "2026-12-11T06:00:00Z", "payload": {"type": kind, **payload}}


class StatusTests(unittest.TestCase):
    def test_one_line_summary_extracts_prose_without_code_or_markdown(self):
        text = '# Finished\n```sh\nsecret-command\n```\n- **Fixed** the [login flow](https://example.com) and added coverage. The tests pass.'
        self.assertEqual(status.one_line(text), "Fixed the login flow and added coverage.")
        self.assertLessEqual(len(status.one_line("A long response " * 100)), 170)
        self.assertEqual(status.one_line("```python\nprint(\"no summary\")\n```"), "")
        self.assertEqual(status.one_line("Updated memory_careers and verified the results."), "Updated memory_careers and verified the results.")

    def test_summaries_use_agent_prose_for_all_providers(self):
        line = "Updated the widget and verified that all checks pass."
        codex_records = [{"type": "response_item", "payload": {"type": "message", "role": "assistant", "content": [{"type": "output_text", "text": line}]}}]
        claude_records = [{"type": "assistant", "message": {"content": [{"type": "thinking", "thinking": "PRIVATE"}, {"type": "text", "text": line}]}}]
        ag_records = [{"type": "PLANNER_RESPONSE", "content": line, "thinking": "PRIVATE"}]
        for provider, records in (("codex", codex_records), ("claude", claude_records), ("antigravity", ag_records)):
            self.assertEqual(status.response_fields(records, provider)["summary"], line)
        self.assertEqual(status.response_fields(codex_records + [codex("task_started")], "codex")["summary"], "")

    def test_rich_preview_is_scoped_to_the_current_turn_and_visible_response(self):
        rows = [
            codex("patch_apply_end", success=True, changes={"old": {}}),
            codex("task_started"),
            codex("patch_apply_end", success=False, changes={"failed": {}}),
            codex("patch_apply_end", success=True, changes={"/repo/a.ts": {"diff": "private"}}),
            codex("task_complete", last_agent_message="<think>private</think>Yes. Fixed the bug. Tests passed."),
        ]
        self.assertEqual(status.response_fields(rows, "codex"), {
            "summary": "Fixed the bug.", "latestResponse": "Yes. Fixed the bug. Tests passed.",
            "changedFiles": ["/repo/a.ts"],
        })
        self.assertEqual(status.response_fields(rows + [codex("user_msg")], "codex"), {"summary": ""})

    def test_claude_edits_require_a_successful_matching_result(self):
        calls = [{"type": "tool_use", "name": "Edit", "id": key, "input": {"file_path": key}}
                 for key in ("a", "b", "c")]
        results = [{"type": "tool_result", "tool_use_id": key, "is_error": key == "b"}
                   for key in ("a", "b", "other")]
        rows = [{"type": "assistant", "message": {"content": calls}},
                {"type": "user", "message": {"content": results}}]
        self.assertEqual(status.response_fields(rows, "claude"), {"summary": "", "changedFiles": ["a"]})

    def test_antigravity_preview_ignores_unrelated_tool_inputs(self):
        rows = [{"type": "PLANNER_RESPONSE", "status": "DONE", "content": "Updated the file.", "tool_calls": [
            {"name": "edit_file", "args": {"Path": "a", "Content": "private"}},
            {"name": "read_file", "args": {"Path": "b"}},
        ]}]
        fields = status.response_fields(rows, "antigravity")
        self.assertEqual(fields["changedFiles"], ["a"])
        self.assertNotIn("private", str(fields))
        self.assertEqual(status.response_fields(rows + [{"type": "USER_INPUT"}], "antigravity"), {"summary": ""})

    def test_preview_skips_short_acknowledgments_and_keeps_short_results(self):
        self.assertEqual(status.one_line("Yes. I updated the cache implementation. The tests passed."), "I updated the cache implementation.")
        self.assertEqual(status.one_line("Done — Build passed."), "Build passed.")
        self.assertEqual(status.one_line("Sure thing.\n**Tests passed.**"), "Tests passed.")
        self.assertEqual(status.one_line("Yes."), "")

    def test_codex_turn_and_question_lifecycle(self):
        start = codex("task_started")
        ask = {"type": "response_item", "payload": {"type": "function_call", "name": "request_user_input", "call_id": "q1"}}
        answer = {"type": "response_item", "payload": {"type": "function_call_output", "call_id": "q1"}}
        self.assertEqual(status.codex_state([start])[0], "working")
        self.assertEqual(status.codex_state([start, ask])[0], "attention")
        self.assertEqual(status.codex_state([start, ask, answer])[0], "working")
        self.assertEqual(status.codex_state([start, codex("task_complete")])[0], "completed")
        self.assertEqual(status.codex_state([start, codex("turn_aborted")])[0], "idle")

    def test_codex_async_question_output_is_not_an_answer(self):
        ask = {"type": "response_item", "payload": {"type": "function_call", "name": "request_user_input_async", "call_id": "async"}}
        receipt = {"type": "response_item", "payload": {"type": "function_call_output", "call_id": "async"}}
        records = [codex("task_started"), ask, receipt, codex("task_complete")]
        self.assertEqual(status.codex_state(records)[0], "attention")
        self.assertEqual(status.codex_state(records + [codex("user_msg")])[0], "working")

    def test_claude_tool_results_and_end_turn(self):
        ask = {"type": "assistant", "message": {"content": [{"type": "tool_use", "name": "AskUserQuestion", "id": "q1"}]}}
        result = {"type": "user", "message": {"content": [{"type": "tool_result", "tool_use_id": "q1"}]}}
        done = {"type": "system", "subtype": "turn_duration"}
        self.assertEqual(status.claude_state([ask])[0], "attention")
        self.assertEqual(status.claude_state([ask, result])[0], "working")
        self.assertEqual(status.claude_state([ask, result, done])[0], "completed")

    def test_hooks_only_flag_actual_attention_signals(self):
        self.assertEqual(status.hook_state("codex", "PermissionRequest", {})[0], "attention")
        self.assertEqual(status.hook_state("claude", "Notification", {"notification_type": "permission_prompt"})[0], "attention")
        self.assertIsNone(status.hook_state("claude", "Notification", {"notification_type": "idle_prompt"}))
        self.assertEqual(status.hook_state("antigravity", "PreToolUse", {"toolCall": {"name": "run_command"}})[0], "working")
        self.assertEqual(status.hook_state("antigravity", "PreToolUse", {"toolCall": {"name": "ask_question"}})[0], "attention")
        self.assertIsNone(status.hook_state("codex", "PostToolUse", {"tool_name": "request_user_input_async"}))

    def test_antigravity_keeps_background_work_and_unknown_states(self):
        self.assertEqual(status.antigravity_state("CASCADE_RUN_STATUS_RUNNING")[0], "working")
        self.assertEqual(status.antigravity_state("CASCADE_RUN_STATUS_IDLE")[0], "completed")
        self.assertEqual(status.antigravity_state("CASCADE_RUN_STATUS_IDLE", not_fully_idle=True)[0], "working")
        self.assertEqual(status.antigravity_state("CASCADE_RUN_STATUS_WAITING_FOR_USER")[0], "attention")
        self.assertEqual(status.antigravity_state("NEW_FUTURE_STATUS")[0], "unknown")

    def test_naive_database_dates_are_utc(self):
        self.assertEqual(status.stamp("2026-12-11 06:00:00"), status.stamp("2026-12-11T06:00:00Z"))

    def test_partial_log_lines_are_ignored(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "log.jsonl"
            path.write_text('garbage\n{"type":"ok"}\n{"type":')
            self.assertEqual(status.tail(path), [{"type": "ok"}])


class IntegrationTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.root = Path(self.directory.name)
        self.environ = patch.dict(os.environ, {"AGENT_SESSIONS_HOME": str(self.root), "CODEX_HOME": str(self.root / ".codex"), "CLAUDE_CONFIG_DIR": str(self.root / ".claude")})
        self.environ.start()

    def tearDown(self):
        self.environ.stop()
        self.directory.cleanup()

    def test_linear_worker_hides_finished_and_closed_children_until_they_reopen(self):
        worker = self.root / ".linear/local-coding-worker"
        database = worker / "database/worker.db"
        database.parent.mkdir(parents=True)
        (worker / "workspaces.json").write_text(json.dumps({
            "workspaces": [{"organizationId": "org", "organizationUrlKey": "team"}],
        }))
        parent_id = "10bb4f00-2b2c-4ecf-83ab-2a3c4cb0c481"
        child_id = "10bb4f00-2b2c-4ecf-83ab-2a3c4cb0c482"
        ready_id = "10bb4f00-2b2c-4ecf-83ab-2a3c4cb0c483"
        claude_id = "10bb4f00-2b2c-4ecf-83ab-2a3c4cb0c484"
        antigravity_id = "10bb4f00-2b2c-4ecf-83ab-2a3c4cb0c485"
        cloud_only_id = "10bb4f00-2b2c-4ecf-83ab-2a3c4cb0c486"
        with contextlib.closing(sqlite3.connect(database)) as conn, conn:
            conn.execute("CREATE TABLE sessions (id TEXT PRIMARY KEY, parent_session_id TEXT, data TEXT)")
            for agent_id, parent, provider, conversation_id, event in (
                (parent_id, None, "codex", "parent", "Stop"),
                (child_id, parent_id, "codex", "child", "Stop"),
                (ready_id, parent_id, "codex", "ready", "Stop"),
                (claude_id, parent_id, "claude", "claude-waiting", "PermissionRequest"),
                (antigravity_id, parent_id, "antigravity", "antigravity-ready", "Stop"),
            ):
                conn.execute("INSERT INTO sessions VALUES (?, ?, ?)", (agent_id, parent, json.dumps({
                    "organizationId": "org",
                    "conversation": {"target": provider, "conversationId": conversation_id},
                })))
                status.record_hook(provider, {"hook_event_name": event, "session_id": conversation_id})
            conn.execute("INSERT INTO sessions VALUES (?, ?, ?)", (cloud_only_id, parent_id, "{}"))
            status.record_hook("claude", {"hook_event_name": "Stop", "session_id": "child"})

        log = self.root / "Library/Logs/Linear/local-coding-worker.log"
        log.parent.mkdir(parents=True)
        now = int(time.time() * 1000)

        def emit(path, agent_id, message, offset):
            with path.open("a") as stream:
                stream.write(json.dumps({"agentSessionId": agent_id, "msg": message, "time": now + offset}) + "\n")

        emit(log.with_suffix(".log.1"), child_id, "closing idle agent", 0)
        emit(log, parent_id, "closing idle agent", 0)
        emit(log, ready_id, "command execution stopped", 0)

        snapshot = status.snapshot()
        items = {row["id"]: row for row in snapshot["sessions"]}
        self.assertEqual(set(items), {"codex:parent", "claude:child", "claude:claude-waiting"})
        self.assertEqual(items["claude:claude-waiting"]["status"], "attention")
        self.assertEqual(snapshot["hiddenWorkbenchSessionIds"], [child_id, ready_id, antigravity_id])
        self.assertEqual(set(snapshot["workbenchParents"].values()), {parent_id})
        self.assertEqual(sorted(snapshot["workbenchParents"]), [child_id, ready_id, claude_id, antigravity_id, cloud_only_id])
        self.assertEqual(items["codex:parent"]["originUrl"], f"https://linear.app/team/workbench/{parent_id}")
        self.assertNotIn("origin", items["claude:child"])

        emit(log, child_id, "command queued", 2)
        emit(log, child_id, "closing idle agent", 1)
        status.record_hook("codex", {"hook_event_name": "UserPromptSubmit", "session_id": "child"})
        snapshot = status.snapshot()
        items = {row["id"]: row for row in snapshot["sessions"]}
        self.assertEqual(snapshot["hiddenWorkbenchSessionIds"], [ready_id, antigravity_id])
        self.assertEqual(items["codex:child"]["originUrl"], f"https://linear.app/team/workbench/{child_id}")
        self.assertEqual(items["codex:child"]["status"], "working")

        emit(log, child_id, "closing idle agent", 3)
        snapshot = status.snapshot()
        self.assertEqual(snapshot["hiddenWorkbenchSessionIds"], [child_id, ready_id, antigravity_id])
        self.assertNotIn("codex:child", {row["id"] for row in snapshot["sessions"]})

    @contextlib.contextmanager
    def live_service(self, payload, code=200):
        requests = []

        class Handler(BaseHTTPRequestHandler):
            def do_POST(self):
                requests.append({"path": self.path, "token": self.headers.get("X-Codeium-Csrf-Token"),
                                 "body": self.rfile.read(int(self.headers.get("Content-Length", 0)))})
                body = json.dumps(payload).encode()
                self.send_response(code)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(body)))
                if code == 302:
                    self.send_header("Location", "http://example.invalid/do-not-send-local-token")
                self.end_headers()
                self.wfile.write(body)

            def log_message(self, *_args):
                pass

        server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        worker = threading.Thread(target=lambda: server.serve_forever(poll_interval=0.01), daemon=True)
        root = self.root / ".gemini/antigravity/daemon"
        root.mkdir(parents=True)
        (root / "hub_test.json").write_text(json.dumps({"pid": os.getpid(), "httpPort": server.server_port, "csrfToken": "LOCAL_TEST_TOKEN"}))
        worker.start()
        try:
            yield requests
        finally:
            server.shutdown()
            server.server_close()
            worker.join(timeout=2)

    def saved_antigravity(self, state="CASCADE_RUN_STATUS_IDLE"):
        root = self.root / ".gemini/antigravity"
        root.mkdir(parents=True, exist_ok=True)
        with contextlib.closing(sqlite3.connect(root / "conversation_summaries.db")) as db:
            db.execute("CREATE TABLE conversation_summaries (conversation_id,title,workspace_uris,status,killed,not_fully_idle,last_modified_time)")
            db.execute("INSERT INTO conversation_summaries VALUES (?,?,?,?,0,0,?)", ("ag-live", "Saved task", '["file:///repo"]', state, time.time() - 60))
            db.commit()

    def test_antigravity_keeps_active_subagents_and_answered_side_questions(self):
        now = time.time()
        self.saved_antigravity()
        root = self.root / ".gemini/antigravity"
        with contextlib.closing(sqlite3.connect(root / "conversation_summaries.db")) as db, db:
            db.execute("ALTER TABLE conversation_summaries ADD COLUMN parent_conversation_id TEXT NOT NULL DEFAULT ''")
            db.execute("ALTER TABLE conversation_summaries ADD COLUMN agent_name TEXT NOT NULL DEFAULT ''")
            db.execute("INSERT INTO conversation_summaries VALUES (?,?,?,?,?,?,?, ?, ?)",
                       ("saved-worker", "Saved worker", "[]", "CASCADE_RUN_STATUS_IDLE", 0, 0, now, "ag-live", "self"))
        for sid in ("running-worker", "done-worker"):
            status.record_hook("antigravity", {"conversationId": sid, "hookEventName": "PreInvocation"})
        side_log = root / "brain/btw/.system_generated/logs/transcript.jsonl"
        side_log.parent.mkdir(parents=True)
        side_log.write_text(json.dumps({"type": "PLANNER_RESPONSE", "status": "DONE",
                                       "created_at": now, "content": "The helper lives in the settings module."}) + "\n")
        payload = {"trajectorySummaries": {
            "ag-live": {"status": "CASCADE_RUN_STATUS_RUNNING", "lastModifiedTime": now,
                        "annotations": {"title": "Main task", "sideQuestionCascadeIds": ["btw", "live-btw"],
                                        "sideQuestionTitles": {"btw": "Where is the helper?"}}},
            "running-worker": {"status": "CASCADE_RUN_STATUS_RUNNING", "lastModifiedTime": now,
                               "trajectoryMetadata": {"parentConversationId": "ag-live", "subagentSpec": {"typeName": "self"}}},
        }}
        summaries = payload["trajectorySummaries"]
        for sid in ("done-worker", "waiting-worker", "live-btw"):
            summaries[sid] = {**summaries["running-worker"], "status": "CASCADE_RUN_STATUS_IDLE"}
        summaries["waiting-worker"]["waitingSteps"] = [
            {"step": {"requestedInteraction": {"permission": {"reason": "Run the test suite"}}}}
        ]
        with self.live_service(payload):
            rows = {item["sessionId"]: item for item in status.snapshot(now)["sessions"]}
            self.assertEqual(set(rows), {"ag-live", "btw", "live-btw", "running-worker", "waiting-worker"})
            self.assertEqual(rows["running-worker"]["status"], "working")
            self.assertEqual(rows["running-worker"]["parentId"], "antigravity:ag-live")
            self.assertNotIn("parentId", rows["live-btw"])
            self.assertNotIn("parentId", rows["btw"])
            self.assertEqual(rows["running-worker"]["parentTitle"], "Main task")
            self.assertEqual(rows["waiting-worker"]["attentionKind"], "approval")
            self.assertEqual(rows["live-btw"]["status"], "completed")
            summaries["waiting-worker"]["waitingSteps"] = []
            summaries["running-worker"]["status"] = "CASCADE_RUN_STATUS_IDLE"
            self.assertEqual({row["sessionId"] for row in status.snapshot(now)["sessions"]},
                             {"ag-live", "btw", "live-btw"})
        self.assertEqual(rows["btw"]["status"], "completed")
        self.assertEqual(rows["btw"]["title"], "Where is the helper?")
        self.assertEqual(rows["btw"]["parentTitle"], "Main task")

    def test_saved_antigravity_subagents_follow_status_and_newer_hooks(self):
        self.saved_antigravity()
        path = self.root / ".gemini/antigravity/conversation_summaries.db"
        with contextlib.closing(sqlite3.connect(path)) as db, db:
            db.execute("ALTER TABLE conversation_summaries ADD COLUMN parent_conversation_id TEXT")
            db.execute("ALTER TABLE conversation_summaries ADD COLUMN agent_name TEXT")
            for sid, state in (("busy", "RUNNING"), ("waiting", "WAITING"), ("done", "IDLE")):
                db.execute("INSERT INTO conversation_summaries VALUES (?,?,?,?,0,0,?,?,?)",
                           (sid, sid, "[]", state, time.time() - 30, "ag-live", "self"))
        self.assertEqual({row["sessionId"] for row in status.snapshot()["sessions"]}, {"ag-live", "busy", "waiting"})
        status.record_hook("antigravity", {"conversationId": "busy", "hookEventName": "Stop"})
        status.record_hook("antigravity", {"conversationId": "done", "hookEventName": "PreInvocation"})
        rows = {row["sessionId"]: row["status"] for row in status.snapshot()["sessions"]}
        self.assertEqual(rows, {"ag-live": "completed", "waiting": "attention", "done": "working"})

    def test_live_antigravity_overrides_idle_database_and_old_stop_hook(self):
        self.saved_antigravity()
        status.record_hook("antigravity", {"conversationId": "ag-live", "hookEventName": "Stop", "fullyIdle": True})
        payload = {"trajectorySummaries": {"ag-live": {"status": "CASCADE_RUN_STATUS_RUNNING", "lastModifiedTime": time.time() - 60,
                   "annotations": {"title": "Implementing a feature"}, "workspaces": [{"workspaceFolderAbsoluteUri": "file:///my%20repo"}]}}}
        with self.live_service(payload) as requests:
            data = status.snapshot()
        item = data["sessions"][0]
        self.assertEqual((item["provider"], item["status"], item["evidence"]), ("antigravity", "working", "live service"))
        self.assertEqual(item["cwd"], "/my repo")
        self.assertEqual(item["title"], "Implementing a feature")
        self.assertEqual(requests[0]["token"], "LOCAL_TEST_TOKEN")
        self.assertEqual(requests[0]["body"], b"{}")
        self.assertTrue(requests[0]["path"].endswith("/GetAllCascadeTrajectories"))
        self.assertNotIn("LOCAL_TEST_TOKEN", json.dumps(data))

    def test_new_long_running_antigravity_session_needs_no_saved_database_or_hook(self):
        payload = {"trajectorySummaries": {"ag-live": {"status": "CASCADE_RUN_STATUS_RUNNING", "lastModifiedTime": time.time() - 2 * status.HORIZON}}}
        with self.live_service(payload):
            data = status.snapshot()
        self.assertEqual(data["sessions"][0]["status"], "working")
        self.assertEqual(data["warnings"], [])

    def test_live_antigravity_transitions_back_to_ready(self):
        payload = {"trajectorySummaries": {"ag-live": {"status": "CASCADE_RUN_STATUS_RUNNING", "lastModifiedTime": time.time()}}}
        with self.live_service(payload):
            self.assertEqual(status.snapshot()["sessions"][0]["status"], "working")
            payload["trajectorySummaries"]["ag-live"]["status"] = "CASCADE_RUN_STATUS_IDLE"
            self.assertEqual(status.snapshot()["sessions"][0]["status"], "completed")

    def test_live_failure_keeps_saved_sessions_and_other_providers(self):
        self.saved_antigravity()
        status.record_hook("claude", {"session_id": "other", "hook_event_name": "UserPromptSubmit"})
        with self.live_service({}, code=503):
            data = status.snapshot()
        self.assertEqual({item["provider"] for item in data["sessions"]}, {"claude", "antigravity"})
        self.assertEqual(len(data["warnings"]), 1)
        self.assertNotIn("LOCAL_TEST_TOKEN", json.dumps(data))

    def test_live_service_works_when_saved_database_is_broken(self):
        root = self.root / ".gemini/antigravity"
        root.mkdir(parents=True)
        (root / "conversation_summaries.db").write_text("broken database")
        with self.live_service({"trajectorySummaries": {"ag-live": {"status": "CASCADE_RUN_STATUS_RUNNING"}}}):
            data = status.snapshot()
        self.assertEqual(data["sessions"][0]["status"], "working")
        self.assertEqual(len(data["warnings"]), 1)

    def test_local_token_is_never_forwarded_through_redirects(self):
        with self.live_service({}, code=302) as requests:
            data = status.snapshot()
        self.assertEqual(len(requests), 1)
        self.assertEqual(len(data["warnings"]), 1)

    def test_changed_live_schema_reports_an_issue_instead_of_hiding_saved_data(self):
        self.saved_antigravity()
        with self.live_service({"future_schema": []}):
            data = status.snapshot()
        self.assertEqual(data["sessions"][0]["status"], "completed")
        self.assertEqual(len(data["warnings"]), 1)

    def test_overlapping_approval_hooks_preserve_every_request(self):
        start = threading.Barrier(8)

        def approve(index):
            start.wait(timeout=5)
            status.record_hook("claude", {
                "session_id": "test", "hook_event_name": "PermissionRequest",
                "tool_use_id": str(index), "tool_name": "Bash",
            })

        with patch.object(status, "terminal_origin", return_value={}), ThreadPoolExecutor(max_workers=8) as pool:
            list(pool.map(approve, range(8)))
        row, = status.snapshot()["sessions"]
        self.assertEqual(row["pendingCount"], 8)

    def test_install_and_uninstall_preserve_relative_settings_symlink(self):
        target = self.root / "dotfiles/settings.json"
        target.parent.mkdir()
        target.write_text('{"theme":"dark","hooks":{}}')
        link = self.root / ".claude/settings.json"
        link.parent.mkdir()
        link.symlink_to("../dotfiles/settings.json")
        with contextlib.redirect_stdout(io.StringIO()):
            status.configure_hooks()
            self.assertTrue(link.is_symlink())
            self.assertIn("PermissionRequest", json.loads(target.read_text())["hooks"])
            status.configure_hooks(False)
        self.assertTrue(link.is_symlink())
        self.assertEqual(json.loads(target.read_text()), {"theme":"dark","hooks":{}})

    def test_uninstall_leaves_unrelated_settings_and_empty_groups_alone(self):
        claude = self.root / ".claude/settings.json"
        claude.parent.mkdir()
        claude.write_text('{"theme":"light"}')
        with contextlib.redirect_stdout(io.StringIO()):
            status.configure_hooks(False)
            self.assertEqual(claude.read_text(), '{"theme":"light"}')
            original = {"hooks": {"PreCompact": [], "Stop": [{"matcher": "custom", "hooks": []}]}}
            claude.write_text(json.dumps(original))
            status.configure_hooks()
            status.configure_hooks(False)
            self.assertEqual(json.loads(claude.read_text()), original)

    def test_install_is_idempotent_preserves_hooks_and_uninstalls_only_ours(self):
        original = {"theme": "dark", "hooks": {"Stop": [{"hooks": [{"type": "command", "command": "existing-hook"}]}]}}
        claude = self.root / ".claude/settings.json"
        claude.parent.mkdir()
        claude.write_text(json.dumps(original))
        antigravity = self.root / ".gemini/config/hooks.json"
        antigravity.parent.mkdir(parents=True)
        antigravity.write_text(json.dumps({"existing": {"Stop": [{"command": "other-hook"}]}}))
        with contextlib.redirect_stdout(io.StringIO()):
            status.configure_hooks()
            once = claude.read_text()
            status.configure_hooks()
            self.assertEqual(claude.read_text(), once)
            self.assertEqual(json.loads(antigravity.read_text())["existing"]["Stop"][0]["command"], "other-hook")
            installed = status.store() / "agent_status.py"
            snapshot = json.loads(subprocess.check_output([sys.executable, str(installed), "snapshot"]))
            self.assertTrue(snapshot["hooksInstalled"])
            self.assertEqual(snapshot["warnings"], [])
            status.configure_hooks(False)
        self.assertFalse((status.store() / "harnesses.json").exists())
        self.assertEqual(json.loads(claude.read_text()), original)
        self.assertEqual(json.loads(antigravity.read_text()), {"existing": {"Stop": [{"command": "other-hook"}]}})
        self.assertTrue(list((status.store() / "backups").glob("claude-*.json")))

    def test_hook_roundtrip_stale_signal_and_no_prompt_storage(self):
        now = time.time()
        payload = {"session_id": "one", "hook_event_name": "PermissionRequest", "cwd": "/repo", "prompt": "PRIVATE", "tool_input": {"secret": "PRIVATE"}}
        status.record_hook("codex", payload)
        data = status.snapshot(now)
        self.assertEqual(data["sessions"][0]["status"], "attention")
        self.assertNotIn("PRIVATE", json.dumps(data))
        self.assertNotIn(b"PRIVATE", (status.store() / "events.sqlite3").read_bytes())
        self.assertEqual(status.snapshot(now + status.STALE + 10)["sessions"][0]["status"], "attention")
        self.assertEqual(status.snapshot(now + 2 * status.HORIZON)["sessions"][0]["status"], "attention")
        status.record_hook("codex", {"session_id": "one", "hook_event_name": "SessionEnd"})
        self.assertEqual(status.snapshot(now + status.HORIZON + 10)["sessions"], [])

    def test_parallel_approvals_clear_only_the_matching_request_for_codex_and_claude(self):
        for provider in ("codex", "claude"):
            with self.subTest(provider=provider):
                common = {"session_id": provider, "tool_name": "Bash"}
                for call, description in (("first", "Run the tests"), ("second", "Check the generated build")):
                    status.record_hook(provider, {**common, "hook_event_name": "PermissionRequest", "tool_use_id": call,
                                                  "tool_input": {"description": description, "command": "PRIVATE_COMMAND"}})
                status.record_hook(provider, {**common, "hook_event_name": "PostToolUse", "tool_use_id": "unrelated"})
                def current():
                    return next(item for item in status.snapshot()["sessions"] if item["provider"] == provider)
                self.assertEqual(current()["pendingCount"], 2)
                self.assertEqual(current()["attentionDetail"], "Run the tests")
                self.assertNotIn(b"PRIVATE_COMMAND", (status.store() / "events.sqlite3").read_bytes())
                status.record_hook(provider, {**common, "hook_event_name": "PostToolUse", "tool_use_id": "first"})
                self.assertEqual((current()["status"], current()["pendingCount"]), ("attention", 1))
                self.assertEqual(current()["attentionDetail"], "Check the generated build")
                status.record_hook(provider, {**common, "hook_event_name": "PostToolUseFailure", "tool_use_id": "second"})
                self.assertEqual(current()["status"], "working")
                self.assertNotIn("attentionDetail", current())

    def test_pending_question_uses_only_the_user_facing_question(self):
        payload = {"session_id": "question", "hook_event_name": "PreToolUse",
                   "tool_name": "request_user_input_async", "tool_use_id": "q1",
                   "tool_input": {"questions": [{"title": "Which branch should I use?", "options": ["PRIVATE_OPTIONS"]}]}}
        status.record_hook("codex", payload)
        item = status.snapshot()["sessions"][0]
        self.assertEqual(item["attentionDetail"], "Which branch should I use?")
        self.assertNotIn("PRIVATE_OPTIONS", json.dumps(item))
        self.assertEqual(status.request_text('Use API_KEY="my private credential"'), "")

    def test_question_survives_unrelated_work_and_notification_does_not_duplicate_approval(self):
        common = {"session_id": "question", "tool_name": "AskUserQuestion", "tool_use_id": "q1"}
        status.record_hook("claude", {**common, "hook_event_name": "PreToolUse"})
        status.record_hook("claude", {**common, "hook_event_name": "PostToolUse", "tool_use_id": "other"})
        self.assertEqual(status.snapshot()["sessions"][0]["attentionKind"], "question")
        status.record_hook("claude", {**common, "hook_event_name": "PostToolUse"})
        self.assertEqual(status.snapshot()["sessions"][0]["status"], "working")
        status.record_hook("claude", {**common, "hook_event_name": "PermissionRequest"})
        status.record_hook("claude", {**common, "hook_event_name": "Notification", "notification_type": "permission_prompt"})
        self.assertEqual(status.snapshot()["sessions"][0]["pendingCount"], 1)

    def test_plan_approval_and_permission_tools_are_attention_signals(self):
        for provider, tool in (("claude", "ExitPlanMode"), ("codex", "request_permissions")):
            status.record_hook(provider, {"session_id": provider, "tool_name": tool, "tool_use_id": "permission", "hook_event_name": "PreToolUse"})
        self.assertEqual([item["attentionKind"] for item in status.snapshot()["sessions"]], ["approval", "approval"])

    def test_elicitation_results_match_requests(self):
        common = {"session_id": "elicitation", "mcp_server_name": "test"}
        for key in ("one", "two"):
            status.record_hook("claude", {**common, "elicitation_id": key, "hook_event_name": "Elicitation"})
        status.record_hook("claude", {**common, "elicitation_id": "one", "hook_event_name": "ElicitationResult"})
        self.assertEqual(status.snapshot()["sessions"][0]["pendingCount"], 1)
        status.record_hook("claude", {**common, "elicitation_id": "two", "hook_event_name": "ElicitationResult"})
        self.assertEqual(status.snapshot()["sessions"][0]["status"], "working")

    def test_async_question_remains_after_agent_finishes_until_person_answers(self):
        common = {"session_id": "async", "tool_name": "request_user_input_async", "tool_use_id": "q1"}
        status.record_hook("codex", {**common, "hook_event_name": "PreToolUse"})
        status.record_hook("codex", {**common, "hook_event_name": "Stop"})
        self.assertEqual(status.snapshot()["sessions"][0]["status"], "attention")
        status.record_hook("codex", {**common, "hook_event_name": "UserPromptSubmit"})
        self.assertEqual(status.snapshot()["sessions"][0]["status"], "working")

    def test_claude_nested_transcripts_keep_active_children_and_hide_finished_ones(self):
        root = self.root / ".claude/projects/project/parent/subagents"
        root.mkdir(parents=True)
        now = time.time()
        for child, stop in (("working", "tool_use"), ("done", "end_turn"), ("stopped", "tool_use")):
            transcript = root / f"agent-{child}.jsonl"
            transcript.write_text(json.dumps({
                "type": "assistant", "timestamp": now, "sessionId": "parent", "agentId": child,
                "message": {"stop_reason": stop, "content": []},
            }) + "\n")
            transcript.with_suffix(".meta.json").write_text(json.dumps({
                "description": "Audit settings", "finished": child == "stopped",
            }))
        rows = status.snapshot()["sessions"]
        self.assertEqual([(r["sessionId"], r["status"]) for r in rows], [("parent:working", "working")])
        self.assertEqual(rows[0]["parentId"], "claude:parent")
        self.assertEqual(rows[0]["title"], "Audit settings")
        self.assertEqual(rows[0]["openUrl"], "claude://resume?session=parent")
        status.record_hook("claude", {"session_id": "parent", "agent_id": "agent-working",
                                      "hook_event_name": "SubagentStop"})
        self.assertEqual(status.snapshot()["sessions"], [])

    def test_parent_finishing_does_not_clear_child_approval(self):
        child = {"session_id": "parent", "agent_id": "child"}
        status.record_hook("claude", {**child, "hook_event_name": "SubagentStart"})
        self.assertEqual(status.snapshot()["sessions"][0]["status"], "working")
        status.record_hook("claude", {"session_id": "parent", "agent_id": "child", "tool_use_id": "child-call", "hook_event_name": "PermissionRequest"})
        status.record_hook("claude", {"session_id": "parent", "hook_event_name": "Stop"})
        self.assertEqual(status.snapshot()["sessions"][0]["attentionKind"], "approval")
        status.record_hook("claude", {"session_id": "parent", "agent_id": "child", "tool_use_id": "child-call", "hook_event_name": "PostToolUse"})
        self.assertEqual(status.snapshot()["sessions"][0]["status"], "working")
        status.record_hook("claude", {**child, "hook_event_name": "SubagentStop"})
        self.assertEqual([(r["sessionId"], r["status"]) for r in status.snapshot()["sessions"]], [("parent", "completed")])

    def test_antigravity_approval_question_resume_and_ready_use_live_waiting_steps(self):
        summary = {"status": "CASCADE_RUN_STATUS_RUNNING", "lastModifiedTime": time.time() - 3 * status.HORIZON,
                   "waitingSteps": [{"stepIndex": 5, "step": {"requestedInteraction": {"permission": {"reason": "Review the file changes", "resource": {"action": "command"}}}}}]}
        with self.live_service({"trajectorySummaries": {"ag-live": summary}}):
            item = status.snapshot()["sessions"][0]
            self.assertEqual((item["status"], item["attentionKind"], item["pendingCount"]), ("attention", "approval", 1))
            self.assertEqual(item["attentionDetail"], "Review the file changes")
            summary["waitingSteps"] = [{"stepIndex": 6, "step": {"requestedInteraction": {"askQuestion": {"questions": [{"question": "Use the existing test fixture?"}]}}}}]
            item = status.snapshot()["sessions"][0]
            self.assertEqual((item["attentionKind"], item["attentionDetail"]), ("question", "Use the existing test fixture?"))
            summary["waitingSteps"] = []
            self.assertEqual(status.snapshot()["sessions"][0]["status"], "working")
            summary.update(status="CASCADE_RUN_STATUS_IDLE", lastModifiedTime=time.time())
            self.assertEqual(status.snapshot()["sessions"][0]["status"], "completed")

    def test_antigravity_idle_waiting_step_is_still_attention_and_killed_is_not(self):
        summary = {"status": "CASCADE_RUN_STATUS_IDLE", "waitingSteps": [{"step": {"requestedInteraction": {"interaction": {"case": "permission", "value": {}}}}}]}
        with self.live_service({"trajectorySummaries": {"ag-live": summary}}):
            self.assertEqual(status.snapshot()["sessions"][0]["status"], "attention")
            summary["killed"] = True
            self.assertEqual(status.snapshot()["sessions"][0]["status"], "idle")

    def test_codex_subagent_visibility_uses_the_merged_status(self):
        now = time.time()
        root = self.root / ".codex"
        root.mkdir()
        spawned = json.dumps({"subagent": {"thread_spawn": {"parent_thread_id": "parent"}}})
        guardian = json.dumps({"subagent": {"other": "guardian"}})

        def write_turn(sid, kind, updated):
            path = root / f"{sid}.jsonl"
            record = codex(kind)
            record["timestamp"] = updated
            path.write_text(json.dumps(record) + "\n")
            return str(path)

        with contextlib.closing(sqlite3.connect(root / "state_5.sqlite")) as db, db:
            db.execute("CREATE TABLE threads (id,title,cwd,rollout_path,updated_at,archived,source,thread_source)")
            db.execute("CREATE TABLE thread_spawn_edges (child_thread_id, parent_thread_id)")
            db.execute("INSERT INTO thread_spawn_edges VALUES ('working', 'parent')")
            for sid, kind, source, thread_source in (
                ("parent", "task_complete", "vscode", "user"),
                ("done", "task_complete", spawned, None),
                ("working", "task_started", None, "subagent"),
                ("approval", "task_complete", spawned, None),
                ("failed", "error", spawned, None),
                ("guardian", "task_complete", guardian, "guardian_review"),
                ("interrupted", "turn_aborted", spawned, None),
                ("hook-only", None, spawned, None),
            ):
                path = write_turn(sid, kind, now - 10) if kind else str(root / "missing.jsonl")
                db.execute("INSERT INTO threads VALUES (?,?,?,?,?,0,?,?)",
                           (sid, sid, "/repo", path, now - 10, source, thread_source))

        status.record_hook("codex", {"session_id": "approval", "hook_event_name": "PermissionRequest"})
        status.record_hook("codex", {"session_id": "hook-only", "hook_event_name": "Stop"})
        rows = status.snapshot()["sessions"]
        self.assertEqual({row["parentId"] for row in rows if row["sessionId"] != "parent"}, {"codex:parent"})
        items = {item["sessionId"]: item["status"] for item in rows}
        self.assertEqual(items, {
            "parent": "completed", "working": "working", "approval": "attention", "failed": "error",
        })

        write_turn("done", "task_started", now)
        items = {item["sessionId"]: item["status"] for item in status.snapshot()["sessions"]}
        self.assertEqual(items["done"], "working")

    def test_old_codex_pending_session_is_enriched_outside_recent_limit(self):
        now = time.time()
        old = now - 3 * status.HORIZON
        root = self.root / ".codex"
        root.mkdir()
        log = root / "old.jsonl"
        record = codex("task_started")
        record["timestamp"] = old
        log.write_text(json.dumps(record) + "\n")
        with contextlib.closing(sqlite3.connect(root / "state_5.sqlite")) as db:
            db.execute("CREATE TABLE threads (id,title,cwd,rollout_path,updated_at,archived)")
            db.execute("INSERT INTO threads VALUES (?,?,?,?,?,0)", ("old", "An old approval", "/old-project", str(log), old))
            for i in range(45):
                db.execute("INSERT INTO threads VALUES (?,?,?,?,?,0)", (str(i), "Recent", "/recent", str(root / "missing"), now))
            db.commit()
        with patch.object(status.time, "time", return_value=old):
            status.record_hook("codex", {"session_id": "old", "tool_use_id": "old-call", "tool_name": "Bash", "hook_event_name": "PermissionRequest"})
        item = status.snapshot(now)["sessions"][0]
        self.assertEqual((item["status"], item["title"]), ("attention", "An old approval"))

    def test_old_claude_pending_session_is_kept_with_its_desktop_link(self):
        old = time.time() - 3 * status.HORIZON
        root = self.root / ".claude/projects/repo"
        root.mkdir(parents=True)
        log = root / "old-claude.jsonl"
        log.write_text(json.dumps({"type": "assistant", "cwd": "/old-repo", "timestamp": old, "message": {"content": []}}) + "\n")
        os.utime(log, (old, old))
        mapping = self.root / "Library/Application Support/Claude/claude-code-sessions/account/org"
        mapping.mkdir(parents=True)
        (mapping / "local_old-desktop.json").write_text(json.dumps({"cliSessionId": "old-claude", "sessionId": "local_old-desktop", "title": "Old Claude approval"}))
        with patch.object(status.time, "time", return_value=old):
            status.record_hook("claude", {"session_id": "old-claude", "tool_use_id": "old-call", "hook_event_name": "PermissionRequest"})
        item = status.snapshot()["sessions"][0]
        self.assertEqual((item["status"], item["title"]), ("attention", "Old Claude approval"))
        self.assertEqual(item["openUrl"], "claude://code/continue?session=local_old-desktop")

    def test_tool_result_resolves_missing_hook_without_later_resurrection(self):
        for provider in ("codex", "claude"):
            status.record_hook(provider, {"session_id": provider, "tool_use_id": "denied-call", "hook_event_name": "PermissionRequest"})
            item = status.session(provider, provider, "Task", "/repo", "working", "Agent continuing", time.time() + 1)
            item["resolvedToolIds"] = ["tool:denied-call"]
            with patch.object(status, "discover_" + provider, return_value=[item]):
                current = next(s for s in status.snapshot()["sessions"] if s["provider"] == provider)
                self.assertEqual(current["status"], "working")
            item["resolvedToolIds"] = []
            with patch.object(status, "discover_" + provider, return_value=[item]):
                current = next(s for s in status.snapshot()["sessions"] if s["provider"] == provider)
                self.assertEqual(current["status"], "working")

    def test_claude_desktop_mapping_opens_the_exact_local_session(self):
        root = self.root / "Library/Application Support/Claude/claude-code-sessions/account/org"
        root.mkdir(parents=True)
        (root / "local_desktop-id.json").write_text(json.dumps({"cliSessionId": "cli-id", "sessionId": "local_desktop-id", "title": "Desktop task"}))
        mapping = status.claude_desktop_sessions()
        self.assertEqual(mapping["cli-id"]["openUrl"], "claude://code/continue?session=local_desktop-id")
        self.assertEqual(status.session("claude", "cli-id", "", "", "idle", "", time.time())["openUrl"], "claude://resume?session=cli-id")

    def test_open_antigravity_only_focuses_requested_conversation(self):
        with self.live_service({}) as requests:
            self.assertEqual(status.focus_antigravity("ag-live"), {"focused": True})
        self.assertTrue(requests[0]["path"].endswith("/SmartFocusConversation"))
        self.assertEqual(json.loads(requests[0]["body"]), {"cascadeId": "ag-live"})

    def test_antigravity_unsupported_focus_reports_fallback_instead_of_success(self):
        with self.live_service({"code": "unimplemented"}, code=501) as requests:
            self.assertEqual(status.focus_antigravity("ag-live"), {"focused": False, "unsupported": True})
        self.assertEqual(len(requests), 1)

    def test_hook_captures_original_iterm_pane_without_launching_a_session(self):
        with patch.dict(os.environ, {"TERM_PROGRAM": "iTerm.app", "ITERM_SESSION_ID": "w0t1p0:ABC-123"}):
            status.record_hook("claude", {"session_id": "terminal", "hook_event_name": "PermissionRequest", "tool_use_id": "one"})
        item = status.snapshot()["sessions"][0]
        self.assertEqual(item["terminalUrl"], "iterm2:reveal?sessionid=w0t1p0%3AABC-123")
        self.assertEqual(item["status"], "attention")

    def test_editor_inheriting_iterm_environment_is_not_treated_as_terminal_pane(self):
        with patch.dict(os.environ, {"TERM_PROGRAM": "vscode", "ITERM_SESSION_ID": "w0t1p0:ABC-123"}):
            status.record_hook("codex", {"session_id": "editor", "hook_event_name": "UserPromptSubmit"})
        self.assertNotIn("terminalUrl", status.snapshot()["sessions"][0])

    def test_terminal_tab_is_used_only_while_the_original_owner_is_alive(self):
        signature = "ttys042  Fri Dec 11 00:00:00 2026"
        with patch.dict(os.environ, {"TERM_PROGRAM": "Apple_Terminal"}), \
             patch.object(status, "process_fields", side_effect=["ttys042 1234", signature]):
            status.record_hook("claude", {"session_id": "terminal", "hook_event_name": "Stop"})
        with patch.object(status, "process_fields", return_value=signature):
            self.assertEqual(status.prepare_terminal("claude:terminal"), {"tty": "/dev/ttys042"})
        with patch.object(status, "process_fields", return_value="ttys042  Fri Dec 11 00:05:00 2026"):
            self.assertEqual(status.prepare_terminal("claude:terminal"), {})
        with patch.object(status, "terminal_origin", return_value={}):
            status.record_hook("claude", {"session_id": "terminal", "hook_event_name": "SessionStart"})
        self.assertNotIn("terminalOrigin", status.snapshot()["sessions"][0])

    def test_tmux_reveals_only_the_pane_and_attached_terminal_that_match(self):
        origin = {"host": "terminal", "pid": 1234, "tty": "/dev/ttys042", "signature": "owner",
                  "tmux": {"socket": "/tmp/tmux-501/example", "pane": "%17"}}
        with patch.object(status, "terminal_origin", return_value={"terminalOrigin": origin}):
            status.record_hook("codex", {"session_id": "tmux", "hook_event_name": "PermissionRequest"})
        with patch.object(status, "process_fields", return_value="owner"), \
             patch.object(status, "run_tmux", side_effect=["/dev/ttys042 $1", "/dev/ttys040", "", ""]) as tmux:
            self.assertEqual(status.prepare_terminal("codex:tmux"), {"tty": "/dev/ttys040"})
        self.assertEqual(tmux.call_args_list[-1].args[-3:], ("select-pane", "-t", "%17"))
        with patch.object(status, "process_fields", return_value="owner"), \
             patch.object(status, "run_tmux", side_effect=["/dev/ttys999 $1"]) as tmux:
            self.assertEqual(status.prepare_terminal("codex:tmux"), {})
        self.assertEqual(tmux.call_count, 1)

    def test_quick_turn_keeps_work_timestamp_through_session_end(self):
        now = time.time()
        for provider in ("codex", "claude", "antigravity"):
            for event, at in (("UserPromptSubmit", now), ("Stop", now + 1), ("SessionEnd", now + 2)):
                with patch.object(status.time, "time", return_value=at):
                    status.record_hook(provider, {"session_id": "quick-turn", "hook_event_name": event})
        rows = status.snapshot(now + 3)["sessions"]
        self.assertEqual(len(rows), 3)
        self.assertTrue(all(row["status"] == "idle" and row["lastWorkAt"] == now + 1 for row in rows))

    def test_newer_transcript_retains_original_terminal_pane(self):
        with patch.dict(os.environ, {"TERM_PROGRAM": "iTerm.app", "ITERM_SESSION_ID": "w0t1p0:ABC-123"}):
            status.record_hook("claude", {"session_id": "terminal", "hook_event_name": "UserPromptSubmit"})
        newer = status.session("claude", "terminal", "Task", "/repo", "working", "Working", time.time() + 1)
        with patch.object(status, "discover_claude", return_value=[newer]):
            item = status.snapshot()["sessions"][0]
        self.assertEqual(item["terminalUrl"], "iterm2:reveal?sessionid=w0t1p0%3AABC-123")
        self.assertEqual(item["evidence"], newer["evidence"])

    def test_async_question_survives_independent_work_until_user_responds(self):
        common = {"session_id": "one", "hook_event_name": "PreToolUse"}
        status.record_hook("codex", {**common, "tool_name": "request_user_input_async"})
        status.record_hook("codex", {**common, "tool_name": "Bash"})
        self.assertEqual(status.snapshot()["sessions"][0]["status"], "attention")
        status.record_hook("codex", {**common, "hook_event_name": "UserPromptSubmit"})
        self.assertEqual(status.snapshot()["sessions"][0]["status"], "working")

    def test_readonly_handles_closed_wal_database_without_sidecars(self):
        source = self.root / "source.sqlite"
        with contextlib.closing(sqlite3.connect(source)) as connection:
            connection.execute("PRAGMA journal_mode=WAL")
            connection.execute("CREATE TABLE items (id INTEGER)")
            connection.execute("INSERT INTO items VALUES (1)")
            connection.commit()
            self.assertEqual(connection.execute("PRAGMA wal_checkpoint(TRUNCATE)").fetchone()[0], 0)
        # Apple SQLite can retain empty sidecars even after the last close.
        path = self.root / "closed.sqlite"
        path.write_bytes(source.read_bytes())
        self.assertFalse(Path(str(path) + "-wal").exists())
        with status.readonly(path) as connection:
            self.assertEqual(connection.execute("SELECT id FROM items").fetchone()[0], 1)
        self.assertFalse(Path(str(path) + "-wal").exists())

    def test_old_imported_log_is_excluded_despite_fresh_file_mtime(self):
        directory = self.root / ".claude/projects/repo"
        directory.mkdir(parents=True)
        (directory / "old.jsonl").write_text(json.dumps({"type": "system", "subtype": "turn_duration", "timestamp": "2020-01-01T00:00:00Z"}) + "\n")
        self.assertEqual(status.snapshot()["sessions"], [])

    def test_reads_all_three_real_file_formats_and_prioritizes_attention(self):
        now = time.time()
        codex_root = self.root / ".codex"
        codex_root.mkdir()
        log = codex_root / "rollout.jsonl"
        record = codex("task_started")
        record["timestamp"] = now
        log.write_text(json.dumps(record) + "\n")
        with contextlib.closing(sqlite3.connect(codex_root / "state_5.sqlite")) as db, db:
            db.execute("CREATE TABLE threads (id,title,cwd,rollout_path,updated_at,archived)")
            db.execute("INSERT INTO threads VALUES (?,?,?,?,?,0)", ("codex1", "Implement feature", "/repo", str(log), now))
        claude_root = self.root / ".claude/projects/repo"
        claude_root.mkdir(parents=True)
        (claude_root / "claude1.jsonl").write_text(json.dumps({"type": "system", "subtype": "turn_duration", "cwd": "/repo", "timestamp": now}) + "\n")
        ag_root = self.root / ".gemini/antigravity"
        ag_root.mkdir(parents=True)
        with contextlib.closing(sqlite3.connect(ag_root / "conversation_summaries.db")) as db, db:
            db.execute("CREATE TABLE conversation_summaries (conversation_id,title,workspace_uris,status,killed,not_fully_idle,last_modified_time)")
            db.execute("INSERT INTO conversation_summaries VALUES (?,?,?,?,0,0,?)", ("ag1", "Review changes", '["file:///my%20project"]', "CASCADE_RUN_STATUS_RUNNING", now))
        status.record_hook("antigravity", {"conversationId": "ag1", "hookEventName": "PreToolUse", "cwd": "/my project", "toolCall": {"name": "ask_question"}})
        snapshot = status.snapshot(now)
        self.assertEqual(snapshot["warnings"], [])
        self.assertEqual([s["provider"] for s in snapshot["sessions"]], ["antigravity", "codex", "claude"])
        self.assertEqual(snapshot["sessions"][0]["title"], "Review changes")
        self.assertEqual(snapshot["sessions"][0]["cwd"], "/my project")
        self.assertEqual(snapshot["sessions"][2]["status"], "completed")

    def test_broken_provider_does_not_hide_other_agents(self):
        directory = self.root / ".codex"
        directory.mkdir()
        (directory / "state_5.sqlite").write_text("broken database")
        status.record_hook("claude", {"session_id": "ok", "hook_event_name": "UserPromptSubmit"})
        data = status.snapshot()
        self.assertEqual(len(data["warnings"]), 1)
        self.assertEqual(data["sessions"][0]["provider"], "claude")

    def test_newer_activity_cannot_clear_hook_approval(self):
        now = time.time()
        status.record_hook("codex", {"session_id": "one", "hook_event_name": "PermissionRequest"})
        item = status.session("codex", "one", "Test", "/repo", "working", "Log activity", now + 10)
        with patch.object(status, "discover_codex", return_value=[item]):
            self.assertEqual(status.snapshot(now)["sessions"][0]["status"], "attention")


if __name__ == "__main__":
    unittest.main()
