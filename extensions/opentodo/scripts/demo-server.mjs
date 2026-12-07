#!/usr/bin/env node
/**
 * Deterministic local OpenTodo HTTP API v1 demo server for reproducible Raycast
 * Store screenshots and isolated testing. Zero external dependencies.
 *
 * Usage:
 *   node scripts/demo-server.mjs [--port 18787]
 */
import http from "node:http";

const portArgIdx = process.argv.indexOf("--port");
const VERBOSE = process.argv.includes("--verbose") || process.env.DEBUG === "1";
const PORT = Number(
  (portArgIdx !== -1 ? process.argv[portArgIdx + 1] : undefined) ||
    process.env.OPENTODO_DEMO_PORT ||
    18787,
);

function ymdOffset(days) {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() + days);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function currentIsoWeek() {
  const d = new Date();
  const tmp = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const dayNum = tmp.getUTCDay() || 7;
  tmp.setUTCDate(tmp.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(tmp.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((tmp - yearStart) / 86400000 + 1) / 7);
  return `${tmp.getUTCFullYear()}-W${String(weekNo).padStart(2, "0")}`;
}

function currentQuarter() {
  const d = new Date();
  return `${d.getFullYear()}-Q${Math.floor(d.getMonth() / 3) + 1}`;
}

function buildSeedData() {
  const now = Date.now();
  const today = ymdOffset(0);
  const yesterday = ymdOffset(-1);
  const tomorrow = ymdOffset(1);
  const in2Days = ymdOffset(2);
  const in3Days = ymdOffset(3);
  const in5Days = ymdOffset(5);
  const weekSector = currentIsoWeek();
  const quarter = currentQuarter();

  const workspaces = [
    {
      id: "ws-personal",
      name: "Personal",
      color: "#059669",
      default: true,
      role: "owner",
      ownerId: "u-demo",
      features: {},
      members: [],
      groups: [],
    },
    {
      id: "ws-work",
      name: "Work",
      color: "#2563eb",
      default: false,
      role: "owner",
      ownerId: "u-demo",
      features: { habits: false, locations: false },
      members: [
        { userId: "u-demo", name: "Alex Rivera", email: "alex@example.com", role: "owner" },
        { userId: "u-maya", name: "Maya Lin", email: "maya@example.com", role: "admin" },
      ],
      groups: [{ id: "g-eng", name: "Engineering", memberIds: ["u-demo", "u-maya"] }],
    },
    {
      id: "ws-family",
      name: "Family",
      color: "#ea580c",
      default: false,
      role: "admin",
      ownerId: "u-demo",
      features: { routines: false, "time-tracking": false, focus: false },
      members: [
        { userId: "u-demo", name: "Alex Rivera", email: "alex@example.com", role: "owner" },
        { userId: "u-sam", name: "Sam Rivera", email: "sam@example.com", role: "admin" },
      ],
      groups: [],
    },
  ];

  const projects = [
    {
      id: "p-home",
      name: "Home Studio",
      color: "#059669",
      workspace_id: null,
      flow_mode: "sequential",
      status: "active",
      description: "Acoustic panels, desk lighting, and cable management plan.\n\nSee [Desk Layout Notes](?note=n-desk).",
      position: 1,
    },
    {
      id: "p-health",
      name: "Health & Reading",
      color: "#7c3aed",
      workspace_id: null,
      flow_mode: "area",
      status: "active",
      description: "Ongoing fitness, nutrition, and reading routines.",
      position: 2,
    },
    {
      id: "p-groceries",
      name: "Groceries",
      color: "#10b981",
      workspace_id: null,
      flow_mode: "parallel",
      reusable: true,
      aisles: true,
      status: "active",
      position: 3,
    },
    {
      id: "p-launch",
      name: "Q4 Product Launch",
      color: "#2563eb",
      workspace_id: "ws-work",
      flow_mode: "parallel",
      billable: true,
      status: "active",
      description: "Launch checklist and client deliverables.",
      position: 4,
    },
    {
      id: "p-api",
      name: "API v2 Migration",
      color: "#0284c7",
      parent_id: "p-launch",
      workspace_id: null,
      flow_mode: "sequential",
      status: "active",
      position: 5,
    },
    {
      id: "p-trip",
      name: "Alps Weekend Trip",
      color: "#ea580c",
      workspace_id: "ws-family",
      flow_mode: "parallel",
      reusable: true,
      status: "active",
      position: 6,
    },
  ];

  const sections = [
    { id: "s-prep", name: "Preparation", project_id: "p-launch", position: 1 },
    { id: "s-release", name: "Release Day", project_id: "p-launch", position: 2 },
    { id: "s-produce", name: "Produce", project_id: "p-groceries", aisle: "produce", position: 1 },
    { id: "s-pantry", name: "Pantry", project_id: "p-groceries", aisle: "pantry", position: 2 },
  ];

  const labels = [
    { id: "l-deep", name: "deep-work", color: "#7c3aed", workspace_id: null, position: 1 },
    { id: "l-quick", name: "quick-win", color: "#059669", workspace_id: null, position: 2 },
    { id: "l-errands", name: "errands", color: "#ea580c", workspace_id: null, position: 3 },
    { id: "l-client", name: "client", color: "#2563eb", workspace_id: "ws-work", position: 1 },
    { id: "l-urgent", name: "urgent", color: "#dc2626", workspace_id: "ws-work", position: 2 },
  ];

  const fields = [
    { id: "cf-effort", name: "Effort", type: "choice", workspace_id: "*", options: "S\nM\nL", position: 1 },
    { id: "cf-client", name: "Client", type: "text", workspace_id: "ws-work", position: 2 },
  ];

  const views = [
    {
      id: "v-deep",
      name: "Deep Focus P1/P2",
      query: "(p1 | p2) & energy: deep & available",
      kind: "list",
      color: "#7c3aed",
      workspace_id: null,
      position: 1,
    },
    {
      id: "v-quick",
      name: "Quick Wins",
      query: "@quick-win & !blocked",
      kind: "list",
      color: "#059669",
      workspace_id: null,
      position: 2,
    },
  ];

  const tasks = [
    {
      id: "t-focus",
      title: "Finalize acoustic panel layout for studio",
      description: "Measure rear wall reflection points and confirm mounting brackets.\n\nReference: [Desk Layout Notes](?note=n-desk)",
      project_id: "p-home",
      priority: 1,
      due: { date: today, time: "10:00" },
      deadline: in2Days,
      day_part: "morning",
      energy: "deep",
      estimate_minutes: 90,
      labels: ["l-deep"],
      fields: { "cf-effort": "L" },
      created_at: now - 5 * 86_400_000,
      position: 1,
    },
    {
      id: "t-focus-sub1",
      title: "Measure desk wall dimensions",
      parent_id: "t-focus",
      project_id: "p-home",
      completed_at: now - 3_600_000,
      position: 1,
    },
    {
      id: "t-focus-sub2",
      title: "Order 6 walnut acoustic slats",
      parent_id: "t-focus",
      project_id: "p-home",
      position: 2,
    },
    {
      id: "t-overdue",
      title: "Renew passport before autumn travel",
      project_id: null,
      workspace_id: null,
      priority: 1,
      due: { date: yesterday },
      deadline: in3Days,
      energy: "low",
      estimate_minutes: 20,
      labels: ["l-errands"],
      created_at: now - 10 * 86_400_000,
      position: 2,
    },
    {
      id: "t-afternoon",
      title: "Review quarterly budget & savings transfer",
      project_id: null,
      workspace_id: null,
      priority: 2,
      due: { date: today, time: "14:30" },
      day_part: "afternoon",
      energy: "medium",
      estimate_minutes: 45,
      recurrence: "every month",
      created_at: now - 3 * 86_400_000,
      position: 3,
    },
    {
      id: "t-evening",
      title: "Prep hiking backpack and headlamps",
      project_id: "p-health",
      priority: 3,
      due: { date: today },
      evening: true,
      energy: "low",
      estimate_minutes: 15,
      labels: ["l-quick"],
      created_at: now - 2 * 86_400_000,
      position: 4,
    },
    {
      id: "t-blocked",
      title: "Mount walnut slats and route USB-C cable",
      project_id: "p-home",
      priority: 2,
      due: { date: today },
      blocked_by: ["t-focus"],
      estimate_minutes: 60,
      created_at: now - 4 * 86_400_000,
      position: 5,
    },
    {
      id: "t-done-today",
      title: "Book dentist check-up for next month",
      project_id: "p-health",
      priority: 4,
      due: { date: today },
      completed_at: now - 7_200_000,
      created_at: now - 6 * 86_400_000,
      position: 6,
    },
    {
      id: "t-inbox-1",
      title: "Compare mechanical keyboard tactile switches",
      project_id: null,
      workspace_id: null,
      priority: 4,
      labels: ["l-quick"],
      estimate_minutes: 15,
      created_at: now - 1_800_000,
      position: 7,
    },
    {
      id: "t-sector-1",
      title: "Organize cloud photo library from summer",
      project_id: null,
      workspace_id: null,
      priority: 3,
      sector: weekSector,
      energy: "low",
      estimate_minutes: 60,
      created_at: now - 8 * 86_400_000,
      position: 8,
    },
    {
      id: "t-upcoming-1",
      title: "Submit electricity meter reading",
      project_id: "p-home",
      priority: 2,
      due: { date: tomorrow, time: "09:00" },
      recurrence: "every month",
      estimate_minutes: 10,
      position: 9,
    },
    {
      id: "t-upcoming-2",
      title: "Pick up espresso beans from roastery",
      project_id: "p-groceries",
      section_id: "s-pantry",
      priority: 3,
      due: { date: in5Days },
      labels: ["l-errands"],
      position: 10,
    },
    {
      id: "t-someday-1",
      title: "Build a custom split ergonomic keyboard",
      project_id: "p-home",
      priority: 4,
      start: "someday",
      position: 11,
    },
    // Work workspace tasks
    {
      id: "t-work-1",
      title: "Ship OpenAPI v2 webhook verification spec",
      project_id: "p-api",
      section_id: "s-prep",
      priority: 1,
      due: { date: today, time: "11:00" },
      deadline: tomorrow,
      energy: "deep",
      estimate_minutes: 120,
      billable: true,
      labels: ["l-client", "l-urgent"],
      fields: { "cf-client": "Northstar Labs", "cf-effort": "L" },
      created_at: now - 4 * 86_400_000,
      position: 1,
    },
    {
      id: "t-work-2",
      title: "Review release notes with product design",
      project_id: "p-launch",
      section_id: "s-release",
      priority: 2,
      due: { date: today, time: "15:00" },
      energy: "medium",
      estimate_minutes: 45,
      billable: true,
      labels: ["l-client"],
      created_at: now - 2 * 86_400_000,
      position: 2,
    },
    // Family workspace task
    {
      id: "t-fam-1",
      title: "Confirm mountain hut reservation for Saturday",
      project_id: "p-trip",
      priority: 2,
      due: { date: today },
      estimate_minutes: 15,
      created_at: now - 3 * 86_400_000,
      position: 1,
    },
  ];

  const notes = [
    {
      id: "n-daily",
      title: `Daily Note · ${today}`,
      day: today,
      workspace_id: null,
      labels: ["l-deep"],
      description:
        "## Morning Plan\n\n- Keep deep-work block free until 11:30 for [Home Studio](?project=p-home).\n- Reference measurements in [Desk Layout Notes](?note=n-desk).\n\n## Highlights\n\n- Morning run felt effortless (5 km).\n- Zero meetings before lunch.",
      updated_at: now - 1_200_000,
      created_at: now - 14_400_000,
    },
    {
      id: "n-desk",
      title: "Desk Layout & Acoustics",
      project_id: "p-home",
      workspace_id: null,
      labels: ["l-deep"],
      description:
        "### Wall Measurements\n\n- Desk width: `180 cm`\n- Rear wall acoustic zone: `240 × 120 cm`\n- Warm bias lighting strip (`2700K`) behind monitor\n\n### Shopping List\n\n- 6× oak/walnut acoustic felt panels\n- Under-desk steel cable tray",
      updated_at: now - 86_400_000,
      created_at: now - 5 * 86_400_000,
    },
    {
      id: "n-reading",
      title: "Reading Queue 2026",
      project_id: "p-health",
      workspace_id: null,
      description:
        "- *Designing Data-Intensive Applications* — Ch. 9\n- *Four Thousand Weeks* — Oliver Burkeman\n- *The Timeless Way of Building* — Christopher Alexander",
      updated_at: now - 2 * 86_400_000,
      created_at: now - 20 * 86_400_000,
    },
    {
      id: "n-tpl-weekly",
      title: "Weekly Review Template",
      template: true,
      workspace_id: null,
      description:
        "## Weekly Review — {{date}} ({{weekday}})\n\n### Wins\n- \n\n### Open Loops\n- \n\n### Next Week Focus\n- ",
      updated_at: now - 10 * 86_400_000,
      created_at: now - 30 * 86_400_000,
    },
    {
      id: "n-work-arch",
      title: "Webhook Signature Architecture",
      project_id: "p-api",
      workspace_id: "ws-work",
      labels: ["l-client"],
      description: "HMAC-SHA256 headers with 5-minute replay window and key rotation support.",
      updated_at: now - 3_600_000,
      created_at: now - 4 * 86_400_000,
    },
  ];

  const habits = [
    {
      id: "h-run",
      untrusted_text: { title: "Morning Run", tiny: "Walk 5 min outside", anchor: "After waking up" },
      project_id: "p-health",
      rule: "every day",
      day_part: "morning",
      current_date: today,
      pending: false,
      overdue: false,
      kept: 6,
      kept_of: 7,
      strength: 89,
      streak: 12,
      best_streak: 21,
      at_risk: false,
      back_on_track: false,
    },
    {
      id: "h-read",
      untrusted_text: { title: "Read 20 Minutes", tiny: "Read 1 page", anchor: "Before sleep" },
      project_id: "p-health",
      rule: "every day",
      day_part: "evening",
      current_date: today,
      pending: true,
      overdue: false,
      kept: 6,
      kept_of: 7,
      strength: 82,
      streak: 7,
      best_streak: 18,
      at_risk: false,
      back_on_track: false,
    },
    {
      id: "h-water",
      untrusted_text: { title: "Drink Water", tiny: "1 glass", anchor: "At desk", unit: "glasses" },
      project_id: "p-health",
      rule: "every day",
      current_date: today,
      pending: true,
      overdue: false,
      kept: 7,
      kept_of: 7,
      strength: 94,
      streak: 16,
      best_streak: 16,
      amount: 8,
      step: 1,
      today_amount: 5,
    },
    {
      id: "h-strength",
      untrusted_text: { title: "Strength Training", tiny: "10 push-ups", anchor: "After work" },
      project_id: "p-health",
      rule: "3 times a week",
      current_date: today,
      pending: true,
      overdue: false,
      kept: 3,
      kept_of: 3,
      strength: 77,
      streak: 4,
      best_streak: 9,
      target: 3,
      period: "week",
      met: 2,
    },
    {
      id: "h-journal",
      untrusted_text: { title: "Evening Shutdown Note", tiny: "Write 1 line", anchor: "At 18:00" },
      project_id: null,
      rule: "every weekday",
      day_part: "evening",
      current_date: today,
      pending: true,
      overdue: false,
      kept: 4,
      kept_of: 7,
      strength: 61,
      streak: 0,
      best_streak: 11,
      at_risk: true,
    },
  ];

  const habitDaysMap = {};
  const patterns = {
    "h-run": ["done", "done", "tiny", "done", "done", "skipped", "done", "done", "done", "done", "done", "done", "done", "done"],
    "h-read": ["done", "done", "missed", "done", "tiny", "done", "done", "done", "done", "done", "done", "done", "done", "pending"],
    "h-water": ["done", "done", "done", "done", "done", "done", "done", "done", "done", "done", "done", "done", "done", "partial"],
    "h-strength": ["done", "rest", "done", "rest", "rest", "done", "rest", "done", "rest", "done", "rest", "rest", "rest", "pending"],
    "h-journal": ["done", "done", "done", "rest", "rest", "done", "done", "missed", "missed", "rest", "rest", "done", "missed", "pending"],
  };
  for (const h of habits) {
    const pat = patterns[h.id] || [];
    const days = [];
    for (let i = 27; i >= 0; i--) {
      const state = pat[(27 - i) % pat.length] ?? "done";
      const entry = { date: ymdOffset(-i), state };
      if (i === 1 && h.id === "h-run") {
        entry.untrusted_text = { note: "Crisp 5 km morning loop along the river." };
      }
      if (i === 2 && h.id === "h-read") {
        entry.untrusted_text = { note: "Finished chapter on consensus algorithms." };
      }
      days.push(entry);
    }
    habitDaysMap[h.id] = days;
  }

  const runningEntry = {
    id: "te-running",
    taskId: "t-focus",
    userId: "u-demo",
    startedAt: now - 14 * 60_000,
    endedAt: null,
    taskTitle: "Finalize acoustic panel layout for studio",
    projectId: "p-home",
    projectName: "Home Studio",
    focus: {
      mode: "pomodoro",
      session: 2,
      plannedEndAt: now + 11 * 60_000,
    },
  };

  const timeEntries = [
    runningEntry,
    {
      id: "te-1",
      taskId: "t-focus",
      startedAt: now - 2 * 3_600_000,
      endedAt: now - 2 * 3_600_000 + 25 * 60_000,
      minutes: 25,
      note: "Pomodoro #1 — desk measurements",
      taskTitle: "Finalize acoustic panel layout for studio",
      projectId: "p-home",
      projectName: "Home Studio",
    },
    {
      id: "te-2",
      taskId: "t-afternoon",
      startedAt: now - 4 * 3_600_000,
      endedAt: now - 4 * 3_600_000 + 35 * 60_000,
      minutes: 35,
      note: "Reconciled recurring bills",
      taskTitle: "Review quarterly budget & savings transfer",
      projectId: null,
      projectName: "Inbox",
    },
    {
      id: "te-3",
      taskId: "t-overdue",
      startedAt: now - 26 * 3_600_000,
      endedAt: now - 26 * 3_600_000 + 40 * 60_000,
      minutes: 40,
      note: "Gathered renewal forms",
      taskTitle: "Renew passport before autumn travel",
      projectId: null,
      projectName: "Inbox",
    },
  ];

  const objectives = [
    { id: "o-q1", title: "Finish Home Studio renovation under budget", period: quarter, done_at: 0, position: 1 },
    { id: "o-q2", title: "Run 300 km this quarter", period: quarter, done_at: 0, position: 2 },
    { id: "o-q3", title: "Ship OpenTodo Raycast Extension to Store", period: quarter, done_at: now - 86_400_000, position: 3 },
    { id: "o-w1", title: "Complete all 5 morning focus sessions", period: weekSector, done_at: 0, position: 1 },
  ];

  const rules = [
    {
      id: "r-morning",
      name: "Morning Briefing to Daily Note",
      enabled: true,
      trigger: { kind: "manual" },
      steps: [{ kind: "find_tasks" }, { kind: "append_daily_note" }],
      workspace_id: "ws-personal",
    },
    {
      id: "r-inbox",
      name: "Triage High-Priority Inbox Tasks",
      enabled: true,
      trigger: { kind: "task_created" },
      steps: [{ kind: "if" }, { kind: "set_focus" }],
      workspace_id: null,
    },
  ];

  const proposals = [
    {
      id: "prop-1",
      rule_id: "r-morning",
      rule_name: "Morning Briefing to Daily Note",
      summary: "Suggest moving 2 low-energy errands to Friday afternoon",
      text: "Move 'Renew passport' and 'Pick up espresso beans' to Friday 15:00.",
      created_at: now - 1_800_000,
    },
  ];

  const me = {
    user: { id: "u-demo", email: "alex@example.com", name: "Alex Rivera", role: "owner" },
    auth: { method: "token", scope: "full", token_name: "raycast-demo" },
    encryption: { enabled: false },
    day_parts: true,
    energy_levels: true,
    time_sectors: true,
    keep_open_subtasks: false,
    closed_list: {
      limit: 5,
      focus_date: today,
      focus: ["t-focus"],
      slots_date: today,
      slots: [],
    },
  };

  return {
    me,
    workspaces,
    projects,
    sections,
    labels,
    fields,
    views,
    tasks,
    notes,
    habits,
    habitDaysMap,
    runningEntry,
    timeEntries,
    objectives,
    rules,
    proposals,
  };
}

const state = buildSeedData();

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    "content-type": "application/json",
    "content-length": Buffer.byteLength(body),
  });
  res.end(body);
}

async function readJsonBody(req) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  if (chunks.length === 0) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    return {};
  }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || "/", `http://127.0.0.1:${PORT}`);
  const p = url.pathname;
  const method = req.method || "GET";
  if (VERBOSE) {
    console.log(`[demo] ${method} ${p}`);
  }

  if (p === "/api/v1/health" || p === "/healthz") {
    return sendJson(res, 200, { status: "ok", version: "1.9.0-demo" });
  }
  if (p === "/api/v1/me" && method === "GET") return sendJson(res, 200, state.me);
  if (p === "/api/v1/workspaces" && method === "GET") return sendJson(res, 200, { workspaces: state.workspaces });
  if (p === "/api/v1/projects" && method === "GET") return sendJson(res, 200, { projects: state.projects });
  if (p === "/api/v1/sections" && method === "GET") return sendJson(res, 200, { sections: state.sections });
  if (p === "/api/v1/labels" && method === "GET") return sendJson(res, 200, { labels: state.labels });
  if (p === "/api/v1/fields" && method === "GET") return sendJson(res, 200, { fields: state.fields });
  if (p === "/api/v1/views" && method === "GET") return sendJson(res, 200, { views: state.views });
  if (p === "/api/v1/tasks" && method === "GET") return sendJson(res, 200, { tasks: state.tasks });
  if (p === "/api/v1/notes" && method === "GET") return sendJson(res, 200, { notes: state.notes });
  if (p === "/api/v1/habits" && method === "GET") return sendJson(res, 200, { habits: state.habits, server_time: Date.now() });
  if (p === "/api/v1/objectives" && method === "GET") return sendJson(res, 200, { objectives: state.objectives });
  if (p === "/api/v1/rules" && method === "GET") return sendJson(res, 200, { rules: state.rules });
  if (p === "/api/v1/me/rules/proposals" && method === "GET") return sendJson(res, 200, { proposals: state.proposals });
  if (p === "/api/v1/me/rules/runs" && method === "GET") return sendJson(res, 200, { runs: [] });
  if (p === "/api/v1/reminders" && method === "GET") return sendJson(res, 200, { reminders: [] });
  if (p === "/api/v1/time-entries/running" && method === "GET") {
    return sendJson(res, 200, { entry: state.runningEntry, serverTime: Date.now() });
  }
  if (p === "/api/v1/time-entries" && method === "GET") {
    return sendJson(res, 200, { entries: state.timeEntries, serverTime: Date.now() });
  }

  const habitMatch = /^\/api\/v1\/habits\/([^/]+)$/.exec(p);
  if (habitMatch && method === "GET") {
    const id = decodeURIComponent(habitMatch[1]);
    const habit = state.habits.find((h) => h.id === id) ?? state.habits[0];
    return sendJson(res, 200, { habit, days: state.habitDaysMap[habit.id] ?? [], server_time: Date.now() });
  }

  const habitLogMatch = /^\/api\/v1\/habits\/([^/]+)\/log$/.exec(p);
  if (habitLogMatch && method === "POST") {
    const id = decodeURIComponent(habitLogMatch[1]);
    const habit = state.habits.find((h) => h.id === id) ?? state.habits[0];
    return sendJson(res, 200, { habit: { ...habit, pending: false }, days: state.habitDaysMap[habit.id] ?? [] });
  }

  const wsActMatch = /^\/api\/v1\/workspaces\/([^/]+)\/activity$/.exec(p);
  if (wsActMatch && method === "GET") {
    return sendJson(res, 200, {
      events: [
        { id: "ev-1", summary: "Completed 'Book dentist check-up'", actor_name: "Alex Rivera", created_at: Date.now() - 3_600_000 },
        { id: "ev-2", summary: "Logged 25m on 'Finalize acoustic panel layout'", actor_name: "Alex Rivera", created_at: Date.now() - 7_200_000 },
      ],
    });
  }

  if (p === "/api/v1/quick-add/parse" && method === "POST") {
    const body = await readJsonBody(req);
    return sendJson(res, 200, { title: body.line || "New task", fields: {}, chips: [], unmatched: [] });
  }

  if (p === "/api/v1/tasks" && method === "POST") {
    const body = await readJsonBody(req);
    const created = { id: `t-demo-${Date.now()}`, ...body, created_at: Date.now() };
    state.tasks.push(created);
    return sendJson(res, 201, created);
  }

  if (p === "/api/v1/time-entries/stop" && method === "POST") {
    const stopped = { ...(state.runningEntry || { id: "te-stop", taskId: "t-focus", startedAt: Date.now() - 600_000 }), endedAt: Date.now(), minutes: 14 };
    state.runningEntry = null;
    return sendJson(res, 200, stopped);
  }

  if (method === "PATCH") {
    const body = await readJsonBody(req);
    return sendJson(res, 200, { id: p.split("/").pop(), ...body });
  }
  if (method === "DELETE") {
    res.writeHead(204);
    res.end();
    return;
  }

  sendJson(res, 200, {});
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`OPENTODO_DEMO_READY http://127.0.0.1:${PORT}`);
});
