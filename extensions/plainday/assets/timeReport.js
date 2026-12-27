import { getFrontMatterInfo, moment, Notice, parseYaml, Platform } from "obsidian";
import { app, plainday } from "../host.js";

/** @import { CachedMetadata, Editor, TFile } from "obsidian" */
/** @import { Period, Unit, WeekRules } from "../shared/datePrompt.js" */
/** @import { BilledChange, BilledRow, Invoice, Ledger, Standing } from "../shared/billing.js" */
/** @import Billing from "../shared/billing.js" */
/** @import Schedule from "./schedule.js" */
/** @import TaskIds from "../shared/taskIds.js" */
/** @import { CheckedLine, TaskProblem } from "../shared/taskIds.js" */
/** @import { Fold, MomentFn, SomeView } from "../host.js" */
/**
 * A link's name, or its path's last part, read as a periodic note's: { unit, date } (the period's
 * first day), or null (reader).
 * @typedef {(linktext: string) => Period | null} NameReader
 *
 * What the report reads of a note (scan): each line as Obsidian shows it, the lines where nothing
 * shows, where the frontmatter ends (-1 for none), the report marker lines and their blocks, and
 * what's left open at the end.
 * @typedef {{ visible: string[], hidden: boolean[], frontmatterEnd: number, starts: number[], ends: number[], blocks: { start: number, end: number }[], unclosed: { line: number, what: string }[] }} Scan
 *
 * The links that end a line (lineLinks): ⭕ and 🗃️, 📝, ↗ and 🚩, each { target, alias }, and the
 * link an old event's title is wrapped in.
 * @typedef {{ target: string, alias: string }} LineLink
 * @typedef {{ marks: LineLink[], notes: LineLink[], from: LineLink[], due: LineLink[], title: LineLink | null }} LineLinks
 *
 * Where the time on a line counts (resolve), and what the line disagrees with: two project links,
 * or a ⭕ against its own note's project.
 * @typedef {{ links?: string[], note?: string, noteProject?: string | null, lineProject: string, event: boolean }} Conflict
 * @typedef {{ project: string | null, archived: boolean, live: string | null, conflict: Conflict | null }} Place
 *
 * What the report asks about notes, by path (appIndex, makeIndex): `kind` is "day", "week",
 * "month", "year" or "other", `props` a note's frontmatter.
 * @typedef {{
 *   exists(path: string): boolean, isProject(path: string): boolean, isArea(path: string): boolean,
 *   isInvoice(path: string): boolean, isTimesheet(path: string): boolean, isTaskNote(path: string): boolean,
 *   isLog(path: string): boolean, kind(path: string): string, inSystem(path: string): boolean,
 *   inInbox(path: string): boolean, outside(path: string): boolean, paths(): string[], parentLink(path: string): string | null,
 *   props?(path: string): Record<string, unknown>, linkDest(linktext: string, fromPath: string): string | null,
 * }} ReportIndex
 *
 * A note the report reads: a daily note, with its date (build), or any note whose lines are checked,
 * with its lines as they show once a check has read them (shown).
 * @typedef {{ date: string, path: string, text: string }} DayNote
 * @typedef {{ path: string, text: string, date?: string | null, kind?: string, shown?: string[] }} ReadNote
 *
 * A note as makeIndex reads it: its tags as Obsidian collects them, its `parent` (`area` on older
 * notes) and its frontmatter.
 * @typedef {{ path: string, tags?: unknown, parent?: unknown, area?: unknown, props?: Record<string, unknown> }} IndexNote
 *
 * What the task checks find on a line (line from 0): a link whose label shows another day than it
 * links (dayLabelProblems), a ⭕ or 🗃️ outside the periodic notes (strayMarkProblems), and a subtask's
 * day line in another project than its note (subtaskProjectProblems).
 * @typedef {{ path: string, line: number, text: string, link: "due" | "forward" | "sent", shows: string, date: string }} DayLabel
 * @typedef {{ path: string, line: number, text: string, marks: string[], named: string[] }} StrayMark
 * A ⭕ or 🗃️ linking a project or area outside Plainday's folders (outsideProblems, OBS-344): its mark, the
 * note it links, and whether the line's time counts toward nothing else.
 * @typedef {{ path: string, line: number, text: string, mark: string, target: string, unassigned: boolean }} OutsideMark
 * @typedef {{ path: string, line: number, text: string, note: string, log: boolean, noteProject: string | null, lineProject: string | null, disputed: boolean }} SubtaskProject
 * A nested task whose own note is filed in another project than its task (nestedNoteProblems).
 * @typedef {{ path: string, line: number, text: string, note: string, taskProject: string, noteProject: string | null }} NestedNote
 *
 * A task whose deadlines differ (deadlineProblems): its lines with a 🚩, the first of them in each
 * note, and each date with where it's set, a line or a task note's `due` (`odd` when DueDate can't
 * write it). A hit is a task line as the check reads it, with its links, its own notes and its 🚩 days.
 * @typedef {{ path: string, line?: number, due?: boolean, odd?: boolean }} DeadlineWhere
 * @typedef {{ path: string, line: number, text: string }} DeadlineLine
 * @typedef {{ key: string, lines: DeadlineLine[], at: DeadlineLine[], dates: { date: string, where: DeadlineWhere[] }[], projects: string[] }} Deadline
 * @typedef {{ note: ReadNote, path: string, line: number, text: string, task: string, id: string | null, links?: LineLinks, own?: string[], flags?: string[] }} DeadlineHit
 *
 * An invoice note as readInvoices finds it, for Billing to read.
 * @typedef {{ path: string, props: Record<string, unknown>, text: string, tagged: boolean, error: string | null }} InvoiceNote
 *
 * A line of a nest, as the report quotes it: its text as shown, and its line from 1.
 * @typedef {{ body: string, line: number }} Context
 *
 * What a line is (classify): its kind, its text after the bullet, a range's match and whether it's a
 * checklist line; and in a nest (parseNote), its indent, its index, the event it is and its 🆓 marks.
 * @typedef {{ kind: string, body: string, entry?: RegExpMatchArray, box?: boolean }} LineKind
 * @typedef {{ free: boolean, stray: boolean }} FreeMarks
 * @typedef {LineKind & { width: number, line: number, event?: ReportEvent, freeLine?: FreeMarks }} NestLine
 *
 * A time entry: its daily note's date and line (from 1), its start and end in minutes after that
 * day's midnight (an end past midnight is over 1440), and the project it counts toward. An ended
 * busy event's span is one too, with its line's times and text.
 * @typedef {{
 *   date: string, line: number, path?: string, project?: string | null, archived?: boolean, subTask?: boolean,
 *   start: number, end: number, minutes: number, crossesMidnight: boolean, free: boolean, note: string, task: string,
 *   context: Context[], top?: number | null, startText?: string, endText?: string, text?: string,
 *   billable?: boolean, disputed?: boolean, report?: Entry,
 * }} Entry
 *
 * A timed event line, and what's under it (parseNote): its start and end in minutes, null when
 * there's none.
 * @typedef {{
 *   date: string, line: number, start: number | null, startText: string, end: number | null, endText: string | null,
 *   endBare: boolean, endNote: string, endFree: boolean, endStray: boolean, lineFree: boolean, lineStray: boolean,
 *   free: boolean, ranges: boolean, minutes: number, text: string, context: Context[], top: number | null,
 *   subTask: boolean, crossesMidnight?: boolean, path?: string, project?: string | null, archived?: boolean,
 * }} ReportEvent
 *
 * A Problem on a line: its kind, the words a report says, and the line. `group` names a Problem
 * about a whole task, said once.
 * @typedef {{
 *   date: string, line: number, kind: string, message: string, text: string, path?: string, note?: string, unit?: Unit,
 *   projects?: (string | null)[], context?: Context[], top?: number | null, start?: number | null, rule?: string,
 *   group?: string, lead?: string, title?: string, other?: { path: string, line: number }, about?: string,
 * }} Problem
 *
 * A Problem on a project's own note: a setting, a loop of parents, an invoice, or a line that
 * disagrees with itself (`conflict`, on each project it names; `side` says which).
 * @typedef {{ kind: string, date: string, path: string, line: number, text: string, event: boolean, lineProject: string, side: "line" | "note", links?: string[], note?: string, noteProject?: string | null, inbox?: boolean }} LineConflict
 * @typedef {{
 *   project: string | null, parent?: string | null, message?: string, said?: string, only?: string,
 *   invoice?: Invoice, noProject?: boolean, problem?: string | null, change?: BilledChange, twice?: { row: BilledRow, invoices: Invoice[] },
 *   kind?: string, path?: string, line?: number, rule?: string, group?: string, named?: string | null, folder?: string | null,
 *   conflict?: LineConflict, folderName?: string, above?: string | null, area?: boolean,
 * }} ProjectProblem
 *
 * A project's money (moneyOf): its rate, `rate_type`, Rate label, cap in minutes, the rate that
 * values non-billable time, a flat fee and the day it was earned.
 * @typedef {{ rate: number | null, type: string | null, label: string, capMinutes: number | null, invest: number | null, fee: number | null, earned: string | null }} Money
 *
 * The report's model (build), with the invoice notes attached (attachBilling).
 * @typedef {{
 *   entries: Entry[], billingEntries: Entry[], disputed: Entry[], problems: Problem[], parent: Map<string, string | null>,
 *   projectProblems: ProjectProblem[], money: Map<string, Money>, events: ReportEvent[], areas: Set<string>,
 *   billing?: { billing: Billing, invoices: Invoice[], ledger: Ledger, index: ReportIndex, byInvoice: Map<Invoice, BilledChange[]> },
 * }} Model
 *
 * What a report covers (inScope): everything, a month (YYYY-MM), a project and those below it, or a
 * week's, month's or year's note's period (2026w38, 2026-09, 2026); and what of the model it holds.
 * A project's report and a period's can carry `linkTarget`, the link text for a weekly, monthly or
 * yearly note (periodLinkTarget), and a project's its timesheet's link text (`sheet`) and whether
 * it's an area.
 * @typedef {(unit: string, key: string) => string} LinkTarget
 * @typedef {{ kind: "project", path: string, linkTarget?: LinkTarget, sheet?: string | null, area?: boolean }} ProjectScope
 * @typedef {{ kind: "period", unit: "week" | "month" | "year", key: string, linkTarget?: LinkTarget }} PeriodScope
 * @typedef {{ kind: "all" } | { kind: "month", month: string } | ProjectScope | PeriodScope} Scope
 * @typedef {{ entries: Entry[], problems: Problem[], projectProblems: ProjectProblem[] }} Scoped
 *
 * A note's link in a report (render's `link`), and a day's note's link text (dayLinks).
 * @typedef {(path: string) => string} NoteLink
 * @typedef {(date: string) => string} DayLink
 *
 * How weeks are counted and periodic notes named (calendar): the week settings, the names' formats
 * by unit, the first day of the week, whether the names are worked out without moment, and the names
 * and first days read so far.
 * @typedef {{ rules: WeekRules | null, names: Record<string, string>, weekStart: number, plain: boolean, memo: Map<string, string | null> }} Calendar
 *
 * The totals of some entries (totals): minutes exact and rounded, billable and 🆓, and Earned and
 * Invested in cents, with whether any entry had a rate for each.
 * @typedef {{ count: number, exact: number, billable: number, free: number, cents: number, rated: boolean, invested: number, valued: boolean }} Totals
 *
 * The cursor's place in a note, and what the timer hotkey does (toggleEntry): a start's edit is
 * `from`, `to`, `text` and `cursor`, a stop's `line` and `text`.
 * @typedef {{ line: number, ch: number }} Cursor
 * @typedef {{ text: string, from?: Cursor, to?: Cursor, cursor?: Cursor, line?: number, error?: undefined }} EntryEdit
 * @typedef {{
 *   action?: "start" | "stop", edit?: EntryEdit, status?: { line: number, text: string }, summary?: string,
 *   jump?: Cursor, choose?: { line: number, label: string }[], pick?: boolean, elsewhere?: boolean, error?: string,
 * }} Toggle
 *
 * A timesheet's report (render), for its project's path; and every report render writes.
 * @typedef {{ kind: "timesheet", path: string }} TimesheetScope
 * @typedef {ProjectScope | PeriodScope | TimesheetScope} ReportScope
 *
 * A column of hoursGrid: its header, and which entries it counts.
 * @typedef {{ head: string, match: (e: Entry) => boolean }} GridColumn
 *
 * A timesheet entry's status (sheet): its mark, its invoice's link, and whether an hourly invoice can bill it.
 * @typedef {{ mark: string, invoice: string, hourly: boolean }} SheetStatus
 *
 * Where a table is in some lines, under its heading (tablesIn).
 * @typedef {{ at: number, end: number, heading: string }} TableAt
 *
 * An edit to a note's text, by character offsets (renameHeading, placeBlock, blockEdits), or why
 * the block can't be placed.
 * @typedef {{ start: number, end: number, text: string, inserted?: boolean, error?: undefined }} TextEdit
 * @typedef {{ error: string }} EditError
 *
 * What writeBlock did: whether it wrote, and whether the block is new; or why it didn't, and whether
 * the open note refused the change. A note writePeriodNotes or writeProjectNotes couldn't update, by
 * name, `heldBack` when the open note refused it.
 * @typedef {{ wrote?: boolean, inserted?: boolean, error?: string, heldBack?: boolean }} WriteResult
 * @typedef {string | { heldBack: string }} BrokenNote
 *
 * Where a weekly, monthly or yearly note goes (periodPlaces): its fixed folder, and its folders by date.
 * @typedef {{ folder: string, dateFolders: string }} PeriodPlace
 *
 * What kind of event a line is, by its form (eventKind), or null for a task.
 * @typedef {"event" | "forwarded" | "canceled" | "meeting" | null} EventKind
 */
export default class TimeReport {
    // Time reports built from the time entries in daily notes. Runs at startup on the desktop
    // (TimeReportOnStartup), and as the command "Plainday: Time report". It writes only to these
    // notes, whatever note is open, under "## Time Report" (OBS-133; "## Time tracking" before, renamed
    // where it heads a block):
    //   - each project or area note with entries (or with a block already): a link to its timesheet
    //     note, its hours, Earned and effective rate, By Project when time was logged to a sub-project,
    //     then By Week or By Month, its invoices, and Problems (which also say what changed since an
    //     invoice, OBS-5);
    //   - each project's timesheet note, beside its note: every entry, billable and 🆓, in one table
    //     with the invoice that billed it (OBS-5, OBS-242), and Problems that say why an entry is ⚠️ (OBS-143);
    //   - each weekly and monthly note in Planner (weeks/, months/, from Notebook Navigator's
    //     patterns) for a period with entries: Hours, by project and by day (weekly) or by week
    //     (monthly), then Earned, the billed projects' money, and its Problems;
    //   - each yearly note (years/): an Hours table and an Earned table, a row per project and a
    //     column per month (headers link to the monthly notes), and Problems.
    // On the desktop, missing periodic notes are created first (PeriodicNotes.ensure). Weeks, and the
    // weekly, monthly and yearly notes' names, follow the week settings, as Jump to date and Schedule
    // name them (calendar(), OBS-91): Sunday to Saturday and gggg[w]ww in the demo.
    // Each report sits between %% time:start %% and %% time:end %%; running it again replaces only
    // that block, and only when the numbers changed (the "Updated" line says when they last did). Summaries
    // only, except the timesheet notes, which hold entry-by-entry detail. Projects in Archive count like
    // any other (OBS-213).
    //
    // A time entry is a bullet directly under a top-level task or event line, one at the left edge
    // (rule 7): `- 9:01am - 9:40am`, optionally `: note`. 🆓 at the start of the note doesn't bill it
    // (`- 5:00pm - 5:30pm: 🆓 not billing`); 🆓 as a word of its own on the task or event line doesn't
    // bill any entry under it, an entry with a 🆓 of its own included (OBS-24; both was a Problem until OBS-12).
    // One under a sub-task isn't counted and is listed (rule 5); one anywhere else is nothing the system
    // defines, and isn't read.
    // `- 3:00pm - ` is a running clock. An end earlier than a pm start past midnight
    // (`10:30pm - 5:51am`) runs into the next day. Lines nested under an entry are notes about
    // it, not entries. Old daily notes (to August 2025) list meetings as `3:15pm⇥[[log|title]]`
    // under ## Meetings, without a bullet; entries under those count too. Anything else that
    // looks like a time range is listed under Problems, never silently skipped. Frontmatter,
    // code blocks and %% / <!-- --> comments are skipped.
    //
    // An event line (`- [<] 4:00pm⇥Title`) with the calendar sync's end time under it (`⇥- 4:30pm`)
    // counts from its start to that end once it has ended, as an entry on the project the line
    // resolves to, else Unassigned (OBS-24); it's checked for overlaps like any entry (OBS-47).
    // The end line takes a note after a colon like an entry does (`⇥- 4:30pm: 🆓 not billing`).
    // ℹ️ after the title, before its ⭕ links, marks an event the calendar says you're free during:
    // not your time, so it's never counted and never overlaps anything. Time entries directly under
    // an event are its time instead: its end line is then ignored, and a 🆓 left there is a Problem.
    // A busy event with a start and no usable end line is a Problem, like a running clock, except
    // that one ending when it starts is quietly nothing. All-day, canceled ([-]) and forwarded ([>])
    // events, and any marker but [<], are never counted.
    //
    // The project an entry belongs to is the ⭕ or 🗃️ on its top-level line, or Unassigned (rule 4,
    // resolve). Only the links that end a line count (OBS-90): a link in the text is part of the title,
    // even a link to a project. Nothing else says where time goes: not a 📝, a ↗ or a log, not `parent`,
    // not another line. A line that disagrees with itself (two project links, or a ⭕ against the project
    // its own note is filed in) counts toward neither, and is listed on both. A project folder note inside
    // another project's folder is a sub-project: its hours also count toward the parent. An archived
    // project (in Archive) counts like any other, an archived sub-project into its live parent too, through
    // its `parent` when no folder says, but a live project is never under an archived one, and an archived
    // project's time is never billed (OBS-213).
    // An area (a folder note tagged exactly #area) counts like a project, as a row of its own, but is
    // never a parent and never has one: the projects inside it don't add up into it.
    // Its note gets a report the way a project's does, and with no `rate` or `rate_type` of its own
    // its time is non-billable (OBS-51).
    //
    // Money comes from project note properties: `rate` (hourly; a sub-project without one uses its
    // parent's), `rate_type` (anything but hourly means no Earned), and a cap from `max_hours`, or
    // `contract_max` ÷ rate. Earned is billable rounded hours × rate. A flat fee's `rate` is the fee,
    // never Earned by the hour; a project's summary divides it by the hours for an effective rate. A
    // `rate` on a non-billable note values its time instead: Invested is its rounded hours × that
    // rate, and never counts as Earned (OBS-156).
    //
    // Time is billable only when it's someone's to bill: the entry has a project, that project's
    // `rate_type` (its own or inherited) isn't `non-billable`, and there's no 🆓 on the entry.
    // Everything else — 🆓, time with no project, a non-billable project — counts as 🆓 instead, so
    // Billable is what could be invoiced and Total is still every hour worked. A project with time
    // and no `rate_type` bills by default and says so in Problems, since quietly invoicing nothing
    // is the worse mistake (OBS-28). Only entries that have already
    // ended count, for hours and money alike (a synced event with its times filled in ahead isn't work yet).
    //
    // Minutes are kept exact; rounding is display only. Each entry rounds UP to the next ROUND_TO
    // minutes (2:01 → 2:15), the way invoices are billed: any work counts, 15 minutes minimum.
    // Everything that touches `app` is at the bottom; the rest is plain functions, tested with
    // `node --test "Config/Scripts/tests/*.test.mjs"`.
    static START = "%% time:start %%";
    static END = "%% time:end %%";
    static HEADING = "## Time Report";
    // Problems open a report as a callout, so they catch the eye (OBS-167): built into Obsidian, and
    // orange in the default theme too, where a checkbox like [!] is only an icon in some themes
    static PROBLEMS = "> [!warning] Problems";
    // The heading before OBS-133, renamed where it heads a block (renameHeading), as is a "## Time
    // report" in any other case
    static OLD_HEADING = "## Time tracking";
    // A project note's By Week table turns into By Month once its entries span more weeks than this
    static WEEKS_MAX = 13;
    // Projects, the Inbox and the archive where Plainday's settings aren't loaded (the Raycast timer, the
    // private tests): Settings.FOLDERS, which settings.test.mjs holds this to (OBS-283)
    static FOLDERS = { projects: "Projects", inbox: "Inbox", archive: "Archive" };
    // What each of the Planner's folders holds, for makeIndex
    /** @type {Record<string, string>} */
    static PLANNER_KIND = { days: "day", weeks: "week", months: "month", years: "year" };
    static QUOTE_MAX = 80;
    static CREATED_KEY = "time-report-created-notes";
    // A project's timesheet note sits beside it, named after it: "Kestrel Outfitters 2026 timesheet"
    static SHEET = " timesheet";
    // Every timesheet carries this class, for the day bands in styles.css (OBS-242)
    static SHEET_CLASS = "pm-timesheet";
    // A timesheet's summary line, its numbers aside (tableHeading), whichever kinds of time it names: its one
    // table's heading. It had two tables before OBS-242, Billable time and 🆓 time.
    static SHEET_HEADING = "### Billable time: # hrs · 🆓 time: # hrs";
    static SHEET_HEADINGS = /^### (?:Billable time: # hrs(?: · 🆓 time: # hrs)?|🆓 time: # hrs)$/u;
    // An invoice's status as the mark in its links, in the timesheets and on the project's note (OBS-117)
    static INVOICE_MARK = { draft: "✏️", sent: "🕒", paid: "✅", canceled: "❌" };
    // The hidden comments a table's header row starts with, before its first column's name: `<!-- … -->` and
    // `%%…%%`, one or more. Better Markdown Tables keeps a table's own settings there, such as its freeze,
    // and the report keeps them through its rewrites without reading what they say (OBS-238, OBS-413).
    static HEADER_COMMENTS = /^(?:\s*(?:<!--.*?-->|%%.*?%%))+/;
    static ROUND_TO = 15;
    static LONG_MINUTES = 12 * 60;
    // Time under a sub-task isn't counted, only listed (Brian, 2026-10-30): counting it too would leave
    // no reason to fix the line
    static SUB_TIME = "is under a nested task, so it isn't counted; move it up to the task at the left edge, or outdent the nested task";

    static TIME = String.raw`\d{1,2}:\d{2}\s?[ap]m`;
    // A time or "all day" starting a text: what follows a moved event's link to its new day
    static AT_TIME = new RegExp(String.raw`^\s*(?:all day|${TimeReport.TIME})`, "i");
    // `9:01am - 9:40am: note`, or `3:00pm - ` still running. En and em dashes count too, since
    // phones turn "--" into one.
    static ENTRY = new RegExp(String.raw`^(${TimeReport.TIME})\s*[-–—]\s*(${TimeReport.TIME})?\s*(?::\s*(.*?))?\s*$`, "i");
    // Starts like a range but isn't one: `10:00 - 11:00am`, `4:34pm - 5:38`, `9am - 10am`
    static RANGEISH = /^\d{1,2}(?::\d{2}\s*(?:[ap]\.?m\.?)?|\s*[ap]\.?m\.?)\s*(?:[-–—−]|to\b|until\b)/i;
    // A time range anywhere in a line, in any of the ways one gets mistyped
    static LOOSE_RANGE = new RegExp([
        String.raw`\d{1,2}:\d{2}(?::\d{2})?\s*(?:[ap]\.?m?\.?)?\s*(?:[-–—−]|to\b|until\b)\s*\d`,
        String.raw`\d{1,2}(?:\.\d{2})?\s*[ap]\.?m?\.?\s*(?:[-–—−]|to\b|until\b)\s*\d`,
        String.raw`\b\d{1,2}\s*[-–—−]\s*\d{1,2}(?::\d{2})?\s*[ap]\.?m\b`,
        String.raw`${TimeReport.TIME}.*${TimeReport.TIME}`,
    ].join("|"), "i");
    static BULLET = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/;
    // An entry line up to where its end time goes: `\t- 9:00am - `
    static ENTRY_START = new RegExp(String.raw`^(\s*(?:[-*+]|\d+[.)])\s+)(${TimeReport.TIME})\s*[-–—]\s*`, "i");
    static OLD_EVENT = /^\d{1,2}:\d{2}\s?[ap]m\b/i;
    // A timed event line's body, up to the tab before its title: `[<] 4:00pm⇥`
    static EVENT_HEAD = new RegExp(String.raw`^\[<\]\s+(${TimeReport.TIME})\t`, "i");
    // The calendar sync's end-time line under an event: `4:30pm` on its own, or with a note after a
    // colon like an entry's (`4:30pm: 🆓 not billing this`)
    static END_LINE = new RegExp(String.raw`^(${TimeReport.TIME})(?:\s*:\s*(.*?))?\s*$`, "i");
    // 🆓 as a word of its own on a task or event line (a phone may add U+FE0F); links come out first.
    // The character before it is part of the match, since older iPhones can't run a lookbehind
    // (OBS-199): a replace of FREE_WORDS puts it back with "$1".
    static FREE_WORD = /(?:^|[\s([])🆓\uFE0F?(?=$|[\s.,;:!?)\]])/u;
    static FREE_WORDS = /(^|[\s([])🆓\uFE0F?(?=$|[\s.,;:!?)\]])/gu;
    static EMPTY_BRACKETS = /\s*[([]\s*[)\]]/g;
    static LINK = /\[\[[^\]]*\]\]/g;
    // The free mark at the end of an event's title; a phone may leave out the U+FE0F
    static FREE_MARK = /(?:^|\s)ℹ️?$/u;
    // What reads the mark for a line's own note, made from the one in Plainday's settings (`marks.note`,
    // OBS-412) and made again only when that changes; without Plainday's settings it's a new vault's, 📝. A
    // phone may add or drop the U+FE0F. The classes that read it each have a copy (noteLink.test.mjs).
    /** @type {{ mark: string, sign: string, SYMBOL_LINK: RegExp, TRAIL_LINK: RegExp, NOTE: RegExp, SHOWN: RegExp } | null} */
    static made = null;
    static marked() {
        const mark = plainday?.Settings?.get?.()?.marks?.note ?? "📝";
        if (TimeReport.made?.mark === mark) return TimeReport.made;
        TimeReport.made = TimeReport.markedWith([mark]);
        return TimeReport.made;
    }
    // The same for any marks, read alike: `mark` and `sign` are the first's. Changing the mark (LineMarks,
    // OBS-415) reads with two or more while one change is unfinished. The note mark is a link's whole label
    // in each, so with @ for it, `[[Ana Ruiz|@Ana]]` is still a link in the text.
    /** @param {string[]} marks */
    static markedWith(marks) {
        const mark = marks[0];
        const note = `(?:${marks.map((m) => [...m.replace(/\uFE0F/g, "")].map((c) => `\\u{${c.codePointAt(0).toString(16)}}\\uFE0F?`).join("")).join("|")})`;
        return {
            mark,
            // Its first character: a line without it has no note link, so a check can leave it unread
            sign: String.fromCodePoint(mark.codePointAt(0)),
            SYMBOL_LINK: new RegExp(String.raw`\[\[[^\]|]*\|\s*(?:${note}\s*|(?:↗|⭕|🗃|🚩|➡)[^\]]*)\]\]`, "gu"),
            TRAIL_LINK: new RegExp(String.raw`\[\[([^\]|]+)\|\s*(🚩️?\s*\d{1,2}[./-]\d{1,2}\.?|➡️?[^\]]*|${note}|↗️?|⭕️?|🗃️?|(\d{1,2}[./-]\d{1,2}\.?|Wk of \d{1,2}[./-]\d{1,2}\.?|[^\s\]|]+ \d{4}|\d{4}))\s*\]\]$`, "u"),
            NOTE: new RegExp(String.raw`^${note}$`, "u"),
            SHOWN: new RegExp(String.raw`^\s*(?:⭕|🗃|🚩|${note}\s*$|↗)`, "u"),
        };
    }
    // 📝, ↗, ⭕, 🗃️ and 🚩 links, which say nothing about what a line is; a sent line's forward date
    // doesn't either, and comes off by its name (withoutForwardDates)
    static get SYMBOL_LINK() { return TimeReport.marked().SYMBOL_LINK; }
    // A sent line's forward date (OBS-181) by its shape: a link to a note's line with a date for its label,
    // `[[2026-10-08#^k3x9m2|10/8]]` (TaskIds.FORWARD), its name in group 1; or one written with a ➡️ before
    // its date. Whether the name is a periodic note's is the reader's to say (withoutForwardDates); the
    // Raycast timer's dropdown, which has no reader, drops it by its shape alone (itemLabel).
    static FORWARD_LINK = /\[\[([^[\]|#]+)#\^[A-Za-z0-9-]+\|\s*(?:\d{1,2}[./-]\d{1,2}\.?|Wk of \d{1,2}[./-]\d{1,2}\.?|[^\s\]|]+ \d{4}|\d{4})\s*\]\]|\[\[[^\]|]*\|\s*➡[^\]]*\]\]/gu;
    // One of the links that end a line (OBS-90), as TrailingLinks draws them: a due date's 🚩 M/D, a
    // note's 📝 or ↗, a project's ⭕ or an area's 🗃️, alone in its alias; or a forward date (OBS-181),
    // a periodic note's line with a date for its label (TaskIds.FORWARD), or one with a ➡️ in front of
    // its date. A phone may add or drop the U+FE0F. A date label (group 3) counts only on a link to a
    // periodic note's line, which trailLink checks: read the links with it.
    static get TRAIL_LINK() { return TimeReport.marked().TRAIL_LINK; }
    // A link's text when it's a periodic note's line: a name or path, then `#^` and an ID,
    // `2026-09-17#^p7d2qe`; periodicLine reads the name
    static PERIODIC_LINE = /^([^#]+)#\^[A-Za-z0-9-]+$/;
    // The free mark and 🆓, as words between or after those links, as the calendar sync allows them
    static TRAIL_MARK = /(?:^|\s)(?:ℹ|🆓)️?$/u;
    // A block ID ending a line (` ^abc123`, as Copy link to block adds it): Obsidian hides it, so the
    // links before it still end the line
    static BLOCK_ID = /\s\^[A-Za-z0-9-]+$/;
    // An event line whose title is one link, the way lines were written before OBS-57: `[<] 10:00am⇥
    // [[2026-09-14 Review|Review]]`, a log's line with no time yet, a canceled or forwarded event,
    // and the old layout's `10:00am⇥[[Weekly sync#Sep 14|Weekly sync]]` without a bullet. That link
    // is the event's own note. A moved event's link to its new day is told by its shape, any link before
    // its time, as TaskIds.EVENT_LINE tells it (OBS-297).
    static WRAPPED_TITLE = new RegExp(String.raw`^(?:\[<\]\s+(?:(?:all day|${TimeReport.TIME})\s+)?|(?:\[.\]\s+)?(?:\[\[[^\]]*\]\]\s+)?(?:all day|${TimeReport.TIME})\s+)\[\[([^\]|]+)(?:\|[^\]]*)?\]\]$`, "iu");
    static SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    static MONTHS = ["January", "February", "March", "April", "May", "June", "July",
        "August", "September", "October", "November", "December"];

    // ---------------------------------------------------------------- reading a note

    // Minutes after midnight for "9:01am", or null
    /**
     * @param {string} time
     * @returns {number | null}
     */
    minutes(time) {
        const m = String(time).trim().match(/^(\d{1,2}):(\d{2})\s?([ap]m)$/i);
        if (!m) return null;
        const h = Number(m[1]), min = Number(m[2]);
        if (h < 1 || h > 12 || min > 59) return null;
        return (h % 12) * 60 + min + (m[3].toLowerCase() === "pm" ? 720 : 0);
    }

    /**
     * @param {number} minutes
     * @returns {string}
     */
    formatTime(minutes) {
        const m = ((minutes % 1440) + 1440) % 1440;
        const h = Math.floor(m / 60);
        return `${h % 12 || 12}:${String(m % 60).padStart(2, "0")}${h < 12 ? "am" : "pm"}`;
    }

    /**
     * @param {string} line
     * @returns {number}
     */
    indentWidth(line) {
        let w = 0;
        for (const ch of line.match(/^\s*/)[0]) w += ch === "\t" ? 4 : 1;
        return w;
    }

    /** @param {string} text */
    lines(text) {
        return text.split(/\r?\n/);
    }

    // What Obsidian shows as note text. Frontmatter and code blocks are hidden whole; %% and <!-- -->
    // comments are cut out of the lines they touch, so `- [ ] Task %%note%% [[P]]` reads as
    // `- [ ] Task  [[P]]`. Returns { visible: [text per line], hidden: [true where nothing shows],
    // frontmatterEnd (line or -1), starts, ends (report marker lines), blocks: [{ start, end }]
    // (each start paired with the next end), unclosed: [{ line, what }] }.
    /**
     * @param {string[]} lines
     * @returns {Scan}
     */
    scan(lines) {
        const visible = lines.slice();
        const hidden = /** @type {boolean[]} */ (new Array(lines.length).fill(false));
        const starts = [], ends = [], unclosed = [];
        /** @param {number} j */
        const hide = (j) => { hidden[j] = true; visible[j] = ""; };
        let i = 0, frontmatterEnd = -1;
        if (lines[0]?.trimEnd() === "---") {
            frontmatterEnd = lines.findIndex((l, j) => j > 0 && l.trimEnd() === "---");
            if (frontmatterEnd > 0) for (; i <= frontmatterEnd; i++) hide(i);
            else frontmatterEnd = -1;
        }
        const closer = { "%%": "%%", "<!--": "-->" };
        let fence = /** @type {string | null} */ (null), comment = /** @type {"%%" | "<!--" | null} */ (null), openedAt = -1;
        for (; i < lines.length; i++) {
            const t = lines[i].trim();
            if (fence) {
                hide(i);
                if (t.length >= fence.length && t === fence[0].repeat(t.length)) fence = null;
                continue;
            }
            if (!comment) {
                if (t === TimeReport.START) { starts.push(i); continue; }
                if (t === TimeReport.END) { ends.push(i); continue; }
                // A fence opener: three or more backticks (no backtick after them) or tildes
                // (four or more spaces of indent, with no tab from list nesting, is indented code instead)
                const f = t.match(/^(`{3,}|~{3,})(.*)$/);
                const lead = lines[i].match(/^\s*/)[0];
                if (f && !(f[1][0] === "`" && f[2].includes("`")) && (lead.includes("\t") || lead.length < 4)) {
                    fence = f[1]; openedAt = i; hide(i);
                    continue;
                }
            }
            // Cut comments out of the line, carrying an open one over to the next line
            let rest = lines[i], shown = "";
            while (rest) {
                if (comment) {
                    const at = rest.indexOf(closer[comment]);
                    if (at === -1) break;
                    rest = rest.slice(at + closer[comment].length);
                    comment = null;
                    continue;
                }
                const pct = rest.indexOf("%%"), html = rest.indexOf("<!--"), tick = rest.indexOf("`");
                const at = [pct, html].filter((x) => x !== -1).reduce((a, b) => Math.min(a, b), Infinity);
                // Inline code comes first: `%%` in backticks is text, not a comment
                if (tick !== -1 && tick < at) {
                    const run = rest.slice(tick).match(/^`+/)[0];
                    const close = rest.indexOf(run, tick + run.length);
                    const upTo = close === -1 ? tick + run.length : close + run.length;
                    shown += rest.slice(0, upTo);
                    rest = rest.slice(upTo);
                    continue;
                }
                if (at === Infinity) { shown += rest; break; }
                shown += rest.slice(0, at);
                comment = at === pct ? "%%" : "<!--";
                openedAt = i;
                rest = rest.slice(at + comment.length);
            }
            if (shown !== lines[i]) {
                visible[i] = shown;
                if (!shown.trim()) hidden[i] = true;
            }
        }
        if (fence) unclosed.push({ line: openedAt, what: "code block" });
        if (comment) unclosed.push({ line: openedAt, what: comment === "%%" ? "%% comment" : "<!-- comment" });

        const blocks = [];
        for (const st of starts) {
            const e = ends.find((x) => x > st);
            if (e !== undefined && !starts.some((x) => x > st && x < e) && !blocks.some((b) => b.end === e)) blocks.push({ start: st, end: e });
        }
        return { visible, hidden, frontmatterEnd, starts, ends, blocks, unclosed };
    }

    // What a line is: "entry" (a whole range), "open" (running clock), "rangeish" (a bullet that
    // looks like a range but doesn't match), "item" (any other list item), "event" (an old-style
    // meeting line), "heading" or "text"
    /**
     * @param {string} line
     * @returns {LineKind}
     */
    classify(line) {
        const bullet = line.match(TimeReport.BULLET);
        if (bullet) {
            const body = bullet[3].trim();
            const entry = body.match(TimeReport.ENTRY);
            if (entry) return { kind: entry[2] ? "entry" : "open", entry, body };
            if (TimeReport.RANGEISH.test(body)) return { kind: "rangeish", body };
            return { kind: "item", body, box: /^\[.\]/.test(body) };
        }
        const t = line.trim();
        if (/^#{1,6}\s/.test(t)) return { kind: "heading", body: t };
        if (this.indentWidth(line) === 0 && TimeReport.OLD_EVENT.test(t) && !TimeReport.LOOSE_RANGE.test(t.replace(/\[\[[^\]]*\]\]/g, ""))) return { kind: "event", body: t };
        return { kind: "text", body: t };
    }

    // Whether an event line's body carries the free mark after its title (its ⭕ links and a 🆓 aside)
    /**
     * @param {string} body
     * @returns {boolean}
     */
    freeEvent(body) {
        return TimeReport.FREE_MARK.test(this.withoutForwardDates(body.trimEnd().replace(TimeReport.BLOCK_ID, "").replace(TimeReport.SYMBOL_LINK, "")).replace(TimeReport.FREE_WORDS, "$1").replace(TimeReport.EMPTY_BRACKETS, "").trimEnd());
    }

    // Whether a task or event line carries 🆓 as a word of its own (links aside), which frees every
    // entry under it, and whether it holds a 🆓 that isn't one (`Stray🆓`), which counts for nothing
    /**
     * @param {string} body
     * @returns {FreeMarks}
     */
    freeLine(body) {
        const text = body.replace(TimeReport.LINK, "");
        const free = TimeReport.FREE_WORD.test(text);
        return { free, stray: !free && text.includes("🆓") };
    }

    // Reads one daily note. Returns { entries, problems, events, visible }; each entry, problem and
    // event carries `context`, the task line and the lines it's nested under (nearest first), and `top`,
    // the number of the top-level line at the top of its nest (null with none), where resolve reads
    // its project. `visible` is the note's lines as scan shows them.
    // Only time directly under a top-level task or event counts (rule 7). An entry under a sub-task has
    // `subTask`: it's listed, and build counts it nowhere (rule 5). An entry anywhere else is dropped.
    // `events` are the timed event lines: { line, start, end (from the end-time line under it, or
    // null), endText, endNote, endFree (🆓 after the end line's colon), lineFree (🆓 on the event
    // line), free (ℹ️), ranges (time entries under it), minutes, text, top, subTask (nested under a
    // task or event, so its span is time under a sub-task) }. Once an event has ended, build() counts
    // a busy one with an end line as an entry (OBS-24). An event under nothing but plain bullets isn't
    // defined in the system, and isn't read.
    /**
     * @param {string} text
     * @param {string} date
     * @returns {{ entries: Entry[], problems: Problem[], events: ReportEvent[], visible: string[] }}
     */
    parseNote(text, date) {
        const lines = this.lines(text);
        /** @type {Entry[]} */
        const entries = [];
        /** @type {Problem[]} */
        const problems = [];
        /** @type {ReportEvent[]} */
        const events = [];
        const { visible, hidden, starts, blocks, unclosed } = this.scan(lines);
        /** @type {(i: number, kind: string, message: string, context?: Context[], top?: number | null) => number} */
        const problem = (i, kind, message, context = [], top = null) =>
            problems.push({ date, line: i + 1, kind, message, text: (visible[i].trim() || lines[i].trim()), context, top });
        const inBlock = new Array(lines.length).fill(false);
        for (const b of blocks) for (let j = b.start; j <= b.end; j++) inBlock[j] = true;
        for (const s of starts) {
            if (!blocks.some((b) => b.start === s)) problem(s, "markers", "has no matching `%% time:end %%`, so it's ignored; lines after it are still read");
        }
        for (const u of unclosed) problem(u.line, "unclosed", `opens a ${u.what} that never closes, so nothing after it is read`);

        /** @type {NestLine[]} */
        const stack = [];        // open ancestors: { width, kind, body, line }
        /** @type {Set<number>} */
        const strayFlagged = new Set();   // lines with a 🆓 that isn't a word, said once each
        /** @type {(c: { line: number, body: string }, top: number | null) => void} */
        const stray = (c, top) => {
            if (strayFlagged.has(c.line)) return;
            strayFlagged.add(c.line);
            problem(c.line, "free", "has a 🆓 that isn't on its own, so it doesn't count; put a space before it", [{ body: c.body, line: c.line + 1 }], top);
        };
        /** @type {NestLine | null} */
        let oldEvent = null;     // an old-style meeting line still collecting bullets at its own level
        const timedKinds = ["entry", "open", "rangeish"];
        // A checklist or event line, the only lines a nest has a top among
        /** @param {NestLine} c */
        const isLine = (c) => c.box || c.kind === "event";
        // The outermost of `chain` (nearest first) that's one, and its line number when it's at the left edge
        /** @param {NestLine[]} chain */
        const topOf = (chain) => {
            const node = chain.filter(isLine).at(-1) ?? null;
            return { node, line: node?.width === 0 ? node.line : null };
        };

        for (let i = 0; i < lines.length; i++) {
            if (hidden[i]) continue;
            if (inBlock[i]) { stack.length = 0; oldEvent = null; continue; }
            const raw = visible[i];
            if (!raw.trim() || raw.trim() === TimeReport.START || raw.trim() === TimeReport.END) continue;

            const width = this.indentWidth(raw);
            while (stack.length && stack[stack.length - 1].width >= width) stack.pop();
            const node = /** @type {NestLine} */ ({ width, line: i, ...this.classify(raw) });
            const ancestors = stack.slice().reverse();
            stack.push(node);

            const timed = timedKinds.includes(node.kind);
            // An event line, and what sits under it: its end-time line, or time entries in its place
            const head = node.kind === "item" && node.box && node.body.match(TimeReport.EVENT_HEAD);
            if (head) {
                const mark = this.freeLine(node.body);
                const chain = [node, ...ancestors.filter((a) => !(a.kind === "text" && a.width > 0))];
                const top = topOf(chain);
                node.event = {
                    date, line: i + 1, start: this.minutes(head[1]), startText: head[1], end: null, endText: null, endBare: false,
                    endNote: "", endFree: false, endStray: false, lineFree: mark.free, lineStray: mark.stray,
                    free: this.freeEvent(node.body), ranges: false, minutes: 0, text: raw.trim().replace(/\t+/g, " "),
                    context: chain.map((c) => ({ body: c.body, line: c.line + 1 })), top: top.line, subTask: top.node !== node,
                };
                if (node.event.start !== null && top.line !== null) events.push(node.event);
            }
            // Entries directly under the event are its time; a sub-task's entries are the sub-task's
            const under = ancestors.find((a) => a.event)?.event;
            if (under && timed) {
                if (ancestors[0].event) under.ranges = true;
            } else if (under && ancestors[0].event && node.kind === "item" && !node.box) {
                const end = node.body.match(TimeReport.END_LINE);
                if (end && this.minutes(end[1]) === null) {
                    const chain = ancestors.filter((a) => !(a.kind === "text" && a.width > 0));
                    problem(i, "format", "isn't a real time, so it isn't the event's end", chain.map((c) => ({ body: c.body, line: c.line + 1 })), topOf(chain).line);
                    continue;
                }
                if (end) {
                    // The sync's bare end line wins; a noted one (`4:30pm: 🆓`) stands until a bare one comes
                    const bare = !node.body.slice(end.index + end[1].length).includes(":");
                    if (under.endText === null || (bare && !under.endBare)) {
                        const note = (end[2] ?? "").trim();
                        under.end = this.minutes(end[1]);
                        under.endText = end[1];
                        under.endBare = bare;
                        under.endFree = /^🆓/u.test(note);
                        under.endNote = under.endFree ? note.replace(/^🆓\uFE0F?\s*/u, "") : note;
                        under.endStray = !under.endFree && note.includes("🆓");
                    }
                    continue;
                }
            }
            if (width === 0) {
                if (node.kind === "event") oldEvent = node;
                else if (node.kind === "heading" || node.kind === "text" || node.box) oldEvent = null;
            }
            // Nested under an entry: a note about that entry
            if (ancestors.some((a) => timedKinds.includes(a.kind))) continue;

            // Indented continuation text isn't what an entry hangs from
            let context = ancestors.filter((a) => !(a.kind === "text" && a.width > 0));
            if (!context.length && oldEvent) context = [oldEvent];
            // Plain bullets (not checkboxes) and what's under them are never entries: an itinerary,
            // a list of notes. Only a task or event can hold time.
            const plainParent = context.length > 0 && context[0].kind === "item" && !context[0].box;
            // The top of the nest: the outermost task or event line this sits under
            const top = topOf(context);

            if (!timed) {
                // Flag what looks like a time range where an entry could have been meant: a checkbox
                // line that starts with a time, a line under a task or event, or a line starting with a
                // time. Prose, plain lists and tasks that mention "haircut 2-3pm" are left alone.
                const candidate = (node.box ? /^\[.\]\s*\d/.test(node.body) : false)
                    || ((node.kind === "item" && !node.box || (node.kind === "text" && width > 0)) && context.length > 0 && !plainParent)
                    || (width === 0 && node.kind === "text" && /^[\d>]/.test(node.body));
                if (candidate && TimeReport.LOOSE_RANGE.test(node.body) && !/^\[[<>]\]/.test(node.body)
                    && !/^\[-\]\s+(?:all day|\d{1,2}:\d{2}\s?[ap]m)\t/i.test(node.body)) {
                    problem(i, "format", "looks like a time range but isn't a `- h:mmam - h:mmpm` bullet, so it isn't counted",
                        context.map((c) => ({ body: c.body, line: c.line + 1 })), top.line);
                }
                continue;
            }
            // A list under a plain bullet with no task or event above it: an itinerary, never time
            if (plainParent && !top.node) continue;

            const ctx = context.map((c) => ({ body: c.body, line: c.line + 1 }));

            // What looks like time with its format off is listed wherever it could have been meant as
            // time; a well-formed entry is read only where it counts, below
            if (node.kind === "rangeish") {
                problem(i, "format", "doesn't match `h:mmam - h:mmpm`, so it isn't counted", ctx, top.line);
                continue;
            }
            if (node.kind === "open") {
                problem(i, "open", "clock still running (no end time), so it isn't counted", ctx, top.line);
                continue;
            }

            const [, startText, endText, noteRaw] = /** @type {RegExpMatchArray} */ (node.entry);
            const start = this.minutes(startText);
            let end = this.minutes(endText);
            if (start === null || end === null) {
                problem(i, "format", "isn't a real time, so it isn't counted", ctx, top.line);
                continue;
            }
            let crossesMidnight = false;
            if (end < start) {
                if (/pm$/i.test(startText) && /am$/i.test(endText)) {
                    end += 1440;
                    crossesMidnight = true;
                } else {
                    problem(i, "order", "ends before it starts, so it isn't counted", ctx, top.line);
                    continue;
                }
            }
            if (end === start) {
                problem(i, "zero", "starts and ends at the same time", ctx, top.line);
                continue;
            }

            // Only time directly under a top-level task or event counts (rule 7). Under a sub-task it's
            // listed (rule 5); anywhere else it's nothing the system defines, and isn't read at all.
            const direct = top.line !== null && context[0] === top.node;
            const subTask = !direct && top.line !== null && isLine(context[0]);
            if (!direct && !subTask) continue;

            const note = (noteRaw ?? "").trim();
            const own = /^🆓/u.test(note);
            // 🆓 on the task or event line, or a line above it, frees every entry under it
            const marks = context.map((c) => (c.freeLine ??= this.freeLine(c.body)));
            const above = marks.some((m) => m.free);
            const free = own || above;
            const entry = {
                date, line: i + 1, start, end, minutes: end - start, crossesMidnight, free,
                note: free ? note.replace(/^🆓\uFE0F?\s*/u, "") : note,
                task: this.taskText(context[0].body),
                context: ctx,
                top: top.line,
                ...(subTask ? { subTask } : {}),
            };
            entries.push(entry);
            if (subTask) {
                problem(i, "subtime", TimeReport.SUB_TIME, ctx, top.line);
                continue;
            }

            if (!own && note.includes("🆓")) problem(i, "free", "has 🆓 after other text, so it doesn't count; put 🆓 right after the colon", ctx, top.line);
            if (!above) context.filter((c, k) => marks[k].stray).forEach((c) => stray(c, top.line));
            if (entry.minutes >= TimeReport.LONG_MINUTES) problem(i, "long", `is ${this.hours(entry.minutes)} hours long`, ctx, top.line);
        }
        // What each timed event is worth. A free one (ℹ️) is never counted and never a Problem.
        // Entries under a busy one are its time, so its end line is ignored, and a 🆓 left there is
        // said so. Otherwise its span runs from its start to its end line, past midnight when it
        // reads pm → am; a busy event with no usable end is a Problem like a running clock, except
        // that a zero-length one (a reminder) is quietly nothing.
        // Each carries the event's start, so build() can hold it back until the event has begun
        /** @type {(ev: ReportEvent, kind: string, message: string) => number} */
        const eventProblem = (ev, kind, message) => problems.push({ date, line: ev.line, kind, message, text: ev.text, context: ev.context, start: ev.start, top: ev.top });
        for (const ev of events) {
            if (ev.free) continue;
            if (ev.lineStray) stray({ line: ev.line - 1, body: ev.context[0].body }, ev.top);
            if (ev.ranges) {
                if (ev.endFree) eventProblem(ev, "free", "has 🆓 on its end line, but the entries under it are its time, so it doesn't apply; put 🆓 on the entries or the event line");
                ev.end = null;
                continue;
            }
            if (ev.end === null) { eventProblem(ev, "open", "has no end time under it, so it isn't counted"); continue; }
            if (ev.end < ev.start) {
                if (/pm$/i.test(ev.startText) && /am$/i.test(ev.endText)) {
                    ev.end += 1440;
                    ev.crossesMidnight = true;
                } else {
                    eventProblem(ev, "order", "ends before it starts, so it isn't counted");
                    ev.end = null;
                    continue;
                }
            } else if (ev.end === ev.start) {
                ev.end = null;
                continue;
            }
            ev.minutes = ev.end - ev.start;
            if (ev.subTask) { eventProblem(ev, "subtime", TimeReport.SUB_TIME); continue; }
            if (ev.endStray) eventProblem(ev, "free", "has 🆓 after other text on its end line, so it doesn't count; put 🆓 right after the colon");
            if (ev.minutes >= TimeReport.LONG_MINUTES) eventProblem(ev, "long", `is ${this.hours(ev.minutes)} hours long`);
        }
        return { entries, problems, events, visible };
    }

    // An ended busy event with its end line, as the entry the report counts: its span, the end
    // line's note, 🆓 from the end line or the event line, and the title as its task
    /**
     * @param {ReportEvent} ev
     * @returns {Entry}
     */
    eventEntry(ev) {
        return {
            date: ev.date, line: ev.line, path: ev.path, project: ev.project, ...(ev.archived ? { archived: true } : {}), ...(ev.subTask ? { subTask: true } : {}), start: ev.start, end: ev.end, minutes: ev.minutes,
            crossesMidnight: !!ev.crossesMidnight, free: ev.endFree || ev.lineFree, note: ev.endNote,
            task: this.taskText(ev.context[0].body), context: ev.context, startText: ev.startText, endText: ev.endText, text: ev.text,
        };
    }

    // A task or event line as plain text for a table: no checkbox, event time, symbol links or
    // date breadcrumbs; other links show their alias. A 🆓 comes out: a timesheet shows it in its own
    // column (OBS-242).
    /**
     * @param {string} body
     * @returns {string}
     */
    taskText(body) {
        const read = this.reader();
        // A moved event's link to its new day (its time follows), or a breadcrumb from before task IDs (a day)
        /** @type {(all: string, target: string, at: number, text: string) => string} */
        const leading = (all, target, at, text) => (TimeReport.AT_TIME.test(text.slice(all.length)) || read(target)?.unit === "day" ? "" : all);
        const text = this.withoutForwardDates(body.trimEnd().replace(TimeReport.BLOCK_ID, "")
            .replace(/^\[.\]\s*/, "")
            .replace(/^\[\[([^[\]|]+)\|[^\]]*\]\]\s*/, leading)
            .replace(TimeReport.OLD_EVENT, "")
            .replace(/^all day\b/i, "")
            .replace(TimeReport.SYMBOL_LINK, ""), read)
            .replace(/\[\[([^\]|]*)\|([^\]]*)\]\]/g, "$2")
            .replace(/\[\[([^\]#]*)(?:#[^\]]*)?\]\]/g, "$1");
        return text.replace(TimeReport.FREE_WORDS, "$1").replace(TimeReport.EMPTY_BRACKETS, "")
            .replace(/\s+/g, " ")
            .trim()
            .replace(TimeReport.FREE_MARK, "")
            .trim();
    }

    /**
     * @param {string} body
     * @returns {LineLink[]}
     */
    links(body) {
        return [...body.matchAll(/\[\[([^\]|]+)(?:\|([^\]]*))?\]\]/g)].map((m) => ({
            target: m[1].split(/[#^]/)[0].trim(),
            alias: (m[2] ?? "").trim(),
        })).filter((l) => l.target && !this.isDateLink(l.target));
    }

    // `text` without the forward dates in it, told by their names (FORWARD_LINK, `read`); a ➡️ one
    // by its shape
    /**
     * @param {string} text
     * @param {NameReader} [read]
     * @returns {string}
     */
    withoutForwardDates(text, read = this.reader()) {
        return text.replace(TimeReport.FORWARD_LINK, (/** @type {string} */ all, /** @type {string | undefined} */ target) => (target === undefined || read(target) ? "" : all));
    }

    // Whether a link's target names a day's or a month's note, which no project lookup follows
    /**
     * @param {string} target
     * @param {NameReader} [read]
     * @returns {boolean}
     */
    isDateLink(target, read = this.reader()) {
        const unit = read(target)?.unit;
        return unit === "day" || unit === "month";
    }

    // ---------------------------------------------------------------- projects
    // `index` answers questions about notes: { linkDest(linktext, fromPath) → path | null,
    // isProject(path), isArea(path), isInvoice(path), isTimesheet(path), isTaskNote(path) (tagged #task),
    // isLog(path) (tagged #log, or in a `›logs` folder), parentLink(path) → "[[link]]" | null, exists(path),
    // kind(path) ("day", "week", "month", "year" or "other": Schedule's test, kept for the run),
    // inSystem(path) (rule 12, OBS-208), inInbox(path), outside(path) (a note tagged #project or #area
    // outside Plainday's folders), paths() (Plainday's notes), props(path) (its frontmatter) }.
    // makeIndex builds one from plain data (tests); appIndex from Obsidian's metadata cache.
    //
    // A project, area, invoice or timesheet counts only in Plainday's folders (OBS-344, TaskIds.ownNotes):
    // one tagged so anywhere else is a plain note, and a ⭕ or 🗃️ linking it says why (outsideProblems).
    //
    // Time counts toward a project or an area (OBS-51). An area (#area) takes time linked to it, or to
    // a note filed straight under it, as its own row, but it's never a parent: projects inside it
    // don't add up into it, so it isn't a total of anything.
    /**
     * @param {string} path
     * @param {ReportIndex} index
     */
    counts(path, index) {
        return index.isProject(path) || index.isArea(path);
    }

    // An area and not also a project: its own row, never a parent, 🆓 unless it sets a rate
    /**
     * @param {string} path
     * @param {ReportIndex} index
     */
    isAreaOnly(path, index) {
        return index.isArea(path) && !index.isProject(path);
    }

    // A project or area's link in a report: [[Name]], or [[path/Name|Name]] when another note has its
    // name. An area's link is plain too: the tables list areas under an **Area** row (OBS-167).
    /**
     * @param {string} target
     * @param {string} path
     * @returns {string}
     */
    reportLink(target, path) {
        const name = this.basename(path);
        return target === name ? `[[${name}]]` : `[[${target}|${name}]]`;
    }

    // The mark on a line's link to a project or area: ⭕, or 🗃️ for an area
    /**
     * @param {string} path
     * @param {ReportIndex} index
     * @returns {string}
     */
    linkMark(path, index) {
        return this.isAreaOnly(path, index) ? "🗃️" : "⭕";
    }

    /**
     * @param {string} path
     * @returns {string}
     */
    dirname(path) {
        return path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "";
    }

    /**
     * @param {string} path
     * @returns {string}
     */
    basename(path) {
        return path.split("/").pop().replace(/\.md$/, "");
    }

    // What a note's `parent` points at, when `want` says yes to it. Read only for an archived project
    // (parentProject); parentProblems compares it with the folder.
    /**
     * @param {string} path
     * @param {ReportIndex} index
     * @param {(p: string) => boolean} [want]
     * @returns {string | null}
     */
    areaProject(path, index, want = (p) => index.isProject(p)) {
        const target = index.parentLink(path)?.match(/\[\[([^\]|#]+)/)?.[1]?.trim();
        const dest = target ? index.linkDest(target, path) : null;
        return dest && dest !== path && want(dest) ? dest : null;
    }

    // `parent` links a note to the project or area it's filed under, a copy of what its folder says that
    // decides nothing (rule 3), or an invoice to the project it bills (OBS-175). Older notes call it
    // `area`, which is read when a note has no `parent`, so a vault works before its notes are renamed.
    // A note's `parent` link from its frontmatter (`area` on older notes), or null. One pass over
    // the keys, since the report asks for every note's
    /**
     * @param {Record<string, unknown> | null | undefined} fm
     * @returns {string | null}
     */
    parentValue(fm) {
        if (!fm) return null;
        let parent, area;
        for (const k in fm) {
            const lower = k.toLowerCase();
            if (lower === "parent") parent ??= fm[k];
            else if (lower === "area") area ??= fm[k];
        }
        return this.firstLink(parent) ?? this.firstLink(area);
    }

    // A property's link: the value, or a list's first; null when it's empty or not text
    /**
     * @param {unknown} value
     * @returns {string | null}
     */
    firstLink(value) {
        const first = Array.isArray(value) ? /** @type {unknown[]} */ (value)[0] : value;
        return typeof first === "string" && first.trim() ? first : null;
    }

    // The nearest folder note at or above `dir` that `want` says yes to
    /**
     * @param {string} dir
     * @param {string} path
     * @param {ReportIndex} index
     * @param {(p: string) => boolean} [want]
     * @returns {string | null}
     */
    nearestProjectFolder(dir, path, index, want = (p) => index.isProject(p)) {
        for (; dir; dir = this.dirname(dir)) {
            const folderNote = `${dir}/${this.basename(dir)}.md`;
            if (folderNote !== path && index.exists(folderNote) && want(folderNote)) return folderNote;
        }
        return null;
    }

    // The project or area a note belongs to: itself if it's one, else the nearest project or area
    // folder note above it. Its `parent` says nothing (rule 3).
    /**
     * @param {string} path
     * @param {ReportIndex} index
     * @returns {string | null}
     */
    projectOfNote(path, index) {
        const counts = (/** @type {string} */ p) => this.counts(p, index);
        if (counts(path)) return path;
        return this.nearestProjectFolder(this.dirname(path), path, index, counts);
    }

    // The project a project sits inside: the nearest project folder note above its own folder. Never an
    // area, and an area has none: time doesn't roll up into an area, and an area filed inside a project
    // isn't a sub-project billed at its rate. A sub-project's folder can be moved into Archive alone, so
    // a project there reads its `parent` when no folder gives it one (Brian, 2026-10-28); that's the
    // one place a project's `parent` is read (rule 3).
    /**
     * @param {string} path
     * @param {ReportIndex} index
     * @returns {string | null}
     */
    parentProject(path, index) {
        if (this.isAreaOnly(path, index)) return null;
        let dir = this.dirname(path);
        if (this.basename(dir) === this.basename(path)) dir = this.dirname(dir);
        return this.nearestProjectFolder(dir, path, index) ?? (this.isArchived(path) ? this.areaProject(path, index) : null);
    }

    // The links that end a line (OBS-90): { marks: its ⭕ and 🗃️ links, notes: its 📝 links, from: its ↗
    // links, due: its 🚩 links, title: the link an old event's title is wrapped in, or null }, each
    // { target, alias }. Only the run of links that ends the line counts, stepping over the free mark
    // and 🆓 among them, and a block ID after them; a link in the text is part of the title.
    /**
     * @param {string} body
     * @param {NameReader} [read]
     * @returns {LineLinks}
     */
    lineLinks(body, read) {
        const marks = [], own = [], from = [], due = [];
        let rest = body.trimEnd().replace(TimeReport.BLOCK_ID, "").trimEnd();
        for (;;) {
            const link = this.trailLink(rest, read);
            if (link) {
                const target = link[1].split(/[#^]/)[0].trim();
                const symbol = link[2].replace(/[️\s]/g, "");
                if (/^(?:⭕|🗃)$/u.test(symbol)) marks.unshift({ target, alias: link[2] });
                else if (TimeReport.marked().NOTE.test(symbol)) own.unshift({ target, alias: link[2] });
                else if (symbol === "↗") from.unshift({ target, alias: link[2] });
                else if (symbol.startsWith("🚩")) due.unshift({ target, alias: link[2] });
                rest = rest.slice(0, link.index).trimEnd();
                continue;
            }
            const mark = rest.match(TimeReport.TRAIL_MARK);
            if (mark && mark.index > 0) { rest = rest.slice(0, mark.index).trimEnd(); continue; }
            break;
        }
        const notes = own.filter((l) => l.target);
        const wrapped = notes.length ? null : rest.trim().match(TimeReport.WRAPPED_TITLE);
        const title = wrapped ? { target: wrapped[1].split(/[#^]/)[0].trim(), alias: "" } : null;
        return { marks: marks.filter((l) => l.target), notes, from, due, title: title?.target ? title : null };
    }

    // The link that ends `text` (TRAIL_LINK's match), or null. A date label counts only on a link to a
    // periodic note's line (periodicLine). Older iPhones can't run that check in the pattern (a
    // lookbehind, OBS-199), and a pattern can't read a name by the vault's formats (OBS-297), so it's made
    // here. When it fails, no link ends the text: one starting later would need a `|` after this one's,
    // and a date label has none. TrailingLinks.lastLink is the same.
    /**
     * @param {string} text
     * @param {NameReader} [read]
     * @param {RegExp} [links] what reads the links, when the note mark isn't the settings' (markedWith)
     * @returns {RegExpMatchArray | null}
     */
    trailLink(text, read, links = TimeReport.TRAIL_LINK) {
        const m = text.match(links);
        return m && (m[3] === undefined || this.periodicLine(m[1], read)) ? m : null;
    }

    // Whether `target`, a link's text before its `|`, is a periodic note's line: after the last `[[` (the
    // link's own, one inside its text, or one made of the link's second `[` and a `[` after it, as the
    // lookbehind read it, OBS-199), a name or path that reads as a day's, week's, month's or year's note
    // (reader), then `#^` and an ID
    /**
     * @param {string} target
     * @param {NameReader} [read]
     * @returns {boolean}
     */
    periodicLine(target, read = this.reader()) {
        const text = `[[${target}`;
        const m = text.slice(text.lastIndexOf("[[") + 2).match(TimeReport.PERIODIC_LINE);
        return !!m && !!read(m[1]);
    }

    // Where a line's project is read when the line isn't one a top-level line can be: { project: null, … }
    /** @type {Place} */
    static NO_PLACE = { project: null, archived: false, live: null, conflict: null };

    // The one project lookup (rules 4 and 18): where the time at line `i` of the note at `path` counts.
    // `lineAt(n)` gives line n, as it shows. `top` is the top of the line's nest when the caller knows it
    // (nestTop can't see a bullet at the left edge under a meeting line in the form used before August
    // 2025, which is that meeting's time; parseNote can), else nestTop finds it. { project, archived,
    // live, conflict }:
    //   project   the top line's ⭕ or 🗃️, or null. Nothing else on any line says where time goes.
    //   archived  whether that project is in Archive.
    //   live      what a command and Billing read: `project`, or for an archived one the live project
    //             the line's other link names, else null (OBS-213).
    //   conflict  null, or what the line disagrees with: nothing decides, and `project` holds the ⭕ the
    //             line names first. { links: [paths] } for two project links that name different projects,
    //             or { note, noteProject } for a ⭕ against the project its own note is filed in. Each with
    //             `lineProject`, and `event` for an event line, as the Problem is worded for one.
    // In a note that isn't a daily, weekly, monthly or yearly note a line has no project of its own, and
    // a line whose top isn't a checklist or event line at the left edge isn't defined in the system.
    /**
     * @param {(n: number) => string | undefined} lineAt
     * @param {number} i
     * @param {string} path
     * @param {ReportIndex} index
     * @param {number} [top]
     * @returns {Place}
     */
    resolve(lineAt, i, path, index, top = this.nestTop(lineAt, i)) {
        if (index.kind(path) === "other") return TimeReport.NO_PLACE;
        const line = lineAt(top);
        if (!line || this.indentWidth(line) > 0) return TimeReport.NO_PLACE;
        const read = this.classify(line);
        if (read.kind !== "event" && !read.box) return TimeReport.NO_PLACE;
        const links = this.lineLinks(read.body);
        const named = this.named(links, path, index);
        const project = named[0] ?? null;
        if (!project) return TimeReport.NO_PLACE;
        const archived = this.isArchived(project);
        const event = this.eventKind(line) !== null;
        // Its own note is read only to compare with the ⭕, never in its place
        const own = this.ownNote(links, path, index);
        const noteProject = own.map((note) => ({ note, noteProject: this.projectOfNote(note, index) })).find((n) => n.noteProject && n.noteProject !== project) ?? null;
        const conflict = named.length > 1 ? { links: named, lineProject: project, event }
            : noteProject ? { ...noteProject, lineProject: project, event } : null;
        const live = !archived ? project : named.find((p) => !this.isArchived(p)) ?? (noteProject && !this.isArchived(noteProject.noteProject) ? noteProject.noteProject : null);
        return { project, archived, live, conflict };
    }

    // The projects and areas a line's ⭕ and 🗃️ links (lineLinks) name, each once
    /**
     * @param {LineLinks} links
     * @param {string} path
     * @param {ReportIndex} index
     * @returns {string[]}
     */
    named(links, path, index) {
        const dest = (/** @type {LineLink} */ l) => (this.isDateLink(l.target) ? null : index.linkDest(l.target, path));
        return [...new Set(links.marks.map(dest))].filter((d) => d && this.counts(d, index));
    }

    // A line's own notes, as `links` (lineLinks) gives them: what its 📝 links, and the log an older
    // event's title is wrapped in, when that note is in the system or in Archive. A 📝 to any other note
    // is a reference, which nothing compares, and a ↗ is read by nobody (rule 4, *Words*).
    /**
     * @param {LineLinks} links
     * @param {string} path
     * @param {ReportIndex} index
     * @returns {string[]}
     */
    ownNote(links, path, index) {
        return [...links.notes, ...(links.title ? [links.title] : [])]
            .map((l) => (this.isDateLink(l.target) ? null : index.linkDest(l.target, path)))
            .filter((p) => p && (index.inSystem(p) || this.isArchived(p)));
    }

    // The project or area line `i` of `note` ({ path }) counts toward, as resolve reads it; outside the
    // periodic notes, the one its note is in (rule 4). With `live`, for a command, an archived ⭕ is passed
    // over; the task checks read the line as the report counts it, archived projects included (OBS-213).
    // Where the line disagrees with itself it's the ⭕, so the checks don't list the line a second time.
    /**
     * @param {{ path: string }} note
     * @param {number} i
     * @param {string[]} lines
     * @param {ReportIndex} index
     * @param {boolean} [live]
     * @returns {string | null}
     */
    lineProject(note, i, lines, index, live = true) {
        if (index.kind(note.path) === "other") return this.projectOfNote(note.path, index);
        const where = this.resolve((n) => lines[n], i, note.path, index);
        return live ? where.live : where.project;
    }

    // A note's lines as the checks read them: what Obsidian shows (scan), with the report's own blocks
    // left out, as parseNote leaves them out. Kept on `note`, since each check reads the same ones.
    /**
     * @param {ReadNote} note
     * @returns {string[]}
     */
    shown(note) {
        if (note.shown) return note.shown;
        const { visible, blocks } = this.scan(this.lines(note.text));
        for (const b of blocks) visible.fill("", b.start, b.end + 1);
        return (note.shown = visible);
    }

    // The day a line in a periodic note (`kind`) is listed under: its own, or a week's, month's or year's first
    /**
     * @param {ReadNote} note
     * @param {string} kind
     * @returns {string}
     */
    noteDate(note, kind) {
        return kind === "day" ? note.date ?? this.dailyDate(note.path) : this.periodStart(note.path, kind) ?? this.today();
    }

    // Every top-level line in the periodic notes among `notes` that disagrees with itself or its own note
    // (rule 15), with or without time under it: a ⭕ against the project its own note is filed in, two
    // project links that name different projects, and a ⭕ while its own note waits in the Inbox. One record
    // per line on each project it names, { project, conflict: { side, kind, date, path, line, text, event,
    // lineProject, and note and noteProject, or links, or note and inbox } }. Both sides say the same, so a
    // period's report shows `side` "line" only (inScope). Plain, so the report, renderReports.mjs and the
    // private test run the same code.
    /**
     * @param {ReadNote[]} notes
     * @param {ReportIndex} index
     * @returns {ProjectProblem[]}
     */
    ownNoteProblems(notes, index) {
        /** @type {ProjectProblem[]} */
        const out = [];
        for (const note of notes) {
            const kind = index.kind(note.path);
            if (kind === "other" || !/⭕|🗃/u.test(note.text)) continue;
            const lines = this.shown(note);
            const lineAt = (/** @type {number} */ n) => lines[n];
            lines.forEach((text, i) => {
                if (!/^\S/.test(text) || !/⭕|🗃/u.test(text)) return;
                const { project, conflict } = this.resolve(lineAt, i, note.path, index, i);
                if (!project) return;
                const at = { kind, date: this.noteDate(note, kind), path: note.path, line: i + 1, text: text.trim(), event: this.eventKind(text) !== null, lineProject: project };
                if (conflict?.links) conflict.links.forEach((p, k) => out.push({ project: p, conflict: { ...at, side: k ? "note" : "line", links: conflict.links } }));
                else if (conflict) {
                    const { note: own, noteProject } = conflict;
                    out.push({ project, conflict: { ...at, side: "line", note: own, noteProject } }, { project: noteProject, conflict: { ...at, side: "note", note: own, noteProject } });
                } else {
                    const waiting = this.ownNote(this.lineLinks(this.classify(text).body), note.path, index).find((n) => index.inInbox(n));
                    if (waiting) out.push({ project, conflict: { ...at, side: "line", note: waiting, inbox: true } });
                }
            });
        }
        return out;
    }

    // Every mark on a nested task that counts for nothing (rules 5 and 15): a ⭕, 🗃️, ↗ or task ID on a checklist
    // line nested under a task or event at the left edge. Its 🚩 and 📝 are its own (OBS-194). [{ path, line, text, message }], line counted from 0. A block
    // ID counts only when it's a task's, which a sent line ([>], or one with a forward date) makes it.
    /**
     * @param {ReadNote[]} notes
     * @param {typeof TaskIds} T
     * @returns {{ path: string, line: number, text: string, message: string }[]}
     */
    subTaskProblems(notes, T) {
        const read = this.reader();
        const tasks = /** @type {Set<string>} */ (new Set()), out = /** @type {{ path: string, line: number, text: string, message: string }[]} */ ([]);
        for (const note of notes) {
            for (const line of this.shown(note)) {
                const box = line.match(T.CHECKBOX), id = box ? T.idOf(line) : null;
                if (id && (box[1] === ">" || T.forwardOf(line, read))) tasks.add(id.toLowerCase());
            }
        }
        for (const note of notes) {
            const lines = this.shown(note);
            const lineAt = (/** @type {number} */ n) => lines[n];
            lines.forEach((text, i) => {
                if (!/^\s/.test(text) || !T.CHECKBOX.test(text)) return;
                const top = this.nestTop(lineAt, i);
                if (top === i || this.indentWidth(lines[top]) > 0) return;
                const { marks, from } = this.lineLinks(this.classify(text).body);
                const id = T.idOf(text);
                // A nested task Schedule sent on its own (OBS-254) is one of its subtask's lines, in a periodic note
                // (OBS-380) or in a note: its ID is the subtask's. A note given with no kind is neither.
                const sub = note.kind === "other" ? T.isNestedSent(lines, i, read) : !!note.kind && T.isDayLine(lines, i, read);
                const home = (/** @type {string} */ symbol) => marks.some((l) => l.alias.startsWith(symbol));
                const found = [...(home("⭕") ? ["⭕"] : []), ...(home("🗃") ? ["🗃️"] : []), ...(from.length ? ["↗"] : []),
                    ...(id && !sub && tasks.has(id.toLowerCase()) ? ["task ID"] : [])];
                if (!found.length) return;
                const list = found.length > 1 ? `${found.slice(0, -1).join(", ")} and ${found.at(-1)}` : found[0];
                out.push({ path: note.path, line: i, text: text.trim(), message: `is nested, so its ${list} count${found.length > 1 ? "" : "s"} for nothing: only a task at the left edge can carry ${found.length > 1 ? "them" : "it"}; outdent it, or take ${found.length > 1 ? "them" : "it"} off` });
            });
        }
        return out;
    }

    // A task line: a checklist line at the left edge, nested under nothing (rule 5)
    /**
     * @param {string} text
     * @returns {boolean}
     */
    isTaskLine(text) {
        return /^[-*+]\s+\[.\]/.test(text);
    }

    // Every link to a day on a task line whose label shows another month and day than the day its name reads as
    // (OBS-297): a 🚩, a forward date, or the date in front of a line sent before task IDs. The link still counts
    // on the day its name says; the label is only compared, so the line is listed to be fixed. A label without a
    // month and day isn't compared, and neither is a link to a week, a month or a year. [{ path, line, text, link
    // ("due", "forward" or "sent"), shows ("9/19"), date (YYYY-MM-DD, the day it links) }], line counted from 0.
    /**
     * @param {ReadNote[]} notes
     * @param {typeof TaskIds} T
     * @returns {DayLabel[]}
     */
    dayLabelProblems(notes, T) {
        const read = this.reader(), out = /** @type {DayLabel[]} */ ([]);
        for (const note of notes) {
            if (!note.text.includes("[[")) continue;
            this.shown(note).forEach((text, i) => {
                if (!this.isTaskLine(text) || !text.includes("[[") || this.eventKind(text) !== null) return;
                const links = /** @type {{ link: DayLabel["link"], target: string, label: string }[]} */ (this.lineLinks(this.classify(text).body, read).due.map((l) => ({ link: "due", target: l.target, label: l.alias })));
                const fwd = T?.forwardOf?.(text, read);
                const old = !fwd && T?.oldForward?.(text, read);
                if (fwd) links.push({ link: "forward", target: fwd.linkpath, label: fwd.label });
                if (old) links.push({ link: "sent", target: old.linkpath, label: old.label });
                for (const l of links) {
                    const day = read(l.target), shows = TimeReport.labelDay(l.label);
                    if (day?.unit !== "day" || !shows || TimeReport.sameDay(shows, day.date)) continue;
                    out.push({ path: note.path, line: i, text: text.trim(), link: l.link, shows: shows.shows, date: day.date });
                }
            });
        }
        return out;
    }

    // The month and day a link's label shows, read in the date format set now (Dates, OBS-309): { month, day,
    // shows }, `shows` the date as written ("9/19", "18.9."), or null when it shows none in that format. The labels
    // Plainday writes a day with, each in the format: 🚩 9/17, 9/17, Thu 9/17, 9/17/26. A label written in another
    // format isn't read (under DD.MM.YYYY, "9/17" isn't), and neither is one whose month or day can't be one: under
    // D/M/YY, "9/30" reads as nothing, since 30 isn't a month.
    /**
     * @param {unknown} label
     * @param {string} [format]
     * @returns {{ month: number, day: number, shows: string } | null}
     */
    static labelDay(label, format = TimeReport.dateFormat()) {
        const bare = String(label ?? "").split(String.fromCharCode(0xfe0f)).join("").replace(/^\s*(?:🚩|➡)\s*/u, "");
        let reader = TimeReport.labelReaders.get(format);
        if (!reader) {
            // A dash needs no escape, and in a "u" pattern can't have one
            const sep = (/[./-]/.exec(format) ?? ["/"])[0], s = sep === "-" ? "-" : `\\${sep}`;
            // The year where the format puts it: after the day and month ("9/17/26", "17.09.2026"), or before
            // them ("2026-09-17"); a label leaves it out on a task line
            const yearFirst = format.trim().startsWith("Y"), year = "(?:\\d{2}|\\d{4})";
            const body = yearFirst ? `(?:${year}${s})?(\\d{1,2})${s}(\\d{1,2})` : `(\\d{1,2})${s}(\\d{1,2})(?:${s}${year})?${s}?`;
            reader = { dayFirst: format.indexOf("D") < format.indexOf("M"),
                re: new RegExp(`^(?:\\p{L}{2,9}\\.?,?\\s+)?(${body})\\s*$`, "u") };
            TimeReport.labelReaders.set(format, reader);
        }
        const m = reader.re.exec(bare);
        if (!m) return null;
        const month = +(reader.dayFirst ? m[3] : m[2]), day = +(reader.dayFirst ? m[2] : m[3]);
        return month >= 1 && month <= 12 && day >= 1 && day <= 31 ? { month, day, shows: m[1] } : null;
    }

    // labelDay's reader for each format, made once
    /** @type {Map<string, { dayFirst: boolean, re: RegExp }>} */
    static labelReaders = new Map();

    // The date format Plainday writes in (Dates, OBS-309); "M/D/YY" where Plainday isn't loaded (the Raycast timer)
    /** @returns {string} */
    static dateFormat() {
        return plainday?.Dates?.format?.() ?? "M/D/YY";
    }

    // Whether what a label shows (labelDay) is a date's month and day
    /**
     * @param {{ month: number, day: number }} shows
     * @param {string} date
     * @returns {boolean}
     */
    static sameDay(shows, date) {
        return shows.month === +date.slice(5, 7) && shows.day === +date.slice(8, 10);
    }

    // What a Problem says about a link whose label shows another day (dayLabelProblems): what it shows, the day
    // it counts on, and the fix. A 🚩 is set again with DueDate; a forward date or an older date in front, by hand.
    /**
     * @param {DayLabel} l
     * @returns {string}
     */
    dayLabelText(l) {
        const what = { due: "a 🚩", forward: "a forward date", sent: "a date in front" }[l.link];
        const head = `has ${what} labeled ${l.shows} that links the daily note for ${this.shortDate(l.date)}, the date Plainday reads`;
        return l.link === "due" ? `${head}: run DueDate on the line to set its deadline again` : `${head}: fix its label or its link by hand`;
    }

    // Every ⭕ or 🗃️ at the end of a task line in a note that isn't a daily, weekly, monthly or yearly note
    // (OBS-233). A line there has no project of its own: the note's folder says it (rule 4), so the mark
    // counts for nothing and may name the wrong project. Task lines only (Brian, 2026-11-07): a mark on a plain
    // bullet is text, such as a pointer to another project, and one on a nested line is already a mark on a
    // nested task (subTaskProblems). [{ path, line, text, marks: ["⭕", "🗃️"], named: [the projects they name] }], line
    // counted from 0.
    /**
     * @param {ReadNote[]} notes
     * @param {ReportIndex} index
     * @returns {StrayMark[]}
     */
    strayMarkProblems(notes, index) {
        /** @type {StrayMark[]} */
        const out = [];
        for (const note of notes) {
            if (index.kind(note.path) !== "other" || !/⭕|🗃/u.test(note.text)) continue;
            this.shown(note).forEach((text, i) => {
                if (!this.isTaskLine(text) || !/⭕|🗃/u.test(text)) return;
                const links = this.lineLinks(this.classify(text).body);
                if (!links.marks.length) return;
                out.push({ path: note.path, line: i, text: text.trim(), marks: [...new Set(links.marks.map((m) => (/^\s*🗃/u.test(m.alias) ? "🗃️" : "⭕")))], named: this.named(links, note.path, index) });
            });
        }
        return out;
    }

    // Every ⭕ or 🗃️ on a line the report reads a project from (resolve: a top-level task or event line in a
    // daily, weekly, monthly or yearly note) that links a note tagged #project or #area outside Plainday's
    // folders, which doesn't count (OBS-344), one per note it links. Line counted from 0.
    /**
     * @param {ReadNote[]} notes
     * @param {ReportIndex} index
     * @returns {OutsideMark[]}
     */
    outsideProblems(notes, index) {
        /** @type {OutsideMark[]} */
        const out = [];
        for (const note of notes) {
            if (index.kind(note.path) === "other" || !/⭕|🗃/u.test(note.text)) continue;
            this.shown(note).forEach((text, i) => {
                if (!/⭕|🗃/u.test(text) || this.indentWidth(text) > 0) return;
                const read = this.classify(text);
                if (read.kind !== "event" && !read.box) return;
                const links = this.lineLinks(read.body);
                const seen = new Set();
                const unassigned = !this.named(links, note.path, index).length;
                for (const m of links.marks) {
                    const target = this.isDateLink(m.target) ? null : index.linkDest(m.target, note.path);
                    if (!target || seen.has(target) || !index.outside(target)) continue;
                    seen.add(target);
                    out.push({ path: note.path, line: i, text: text.trim(), mark: /^\s*🗃/u.test(m.alias) ? "🗃️" : "⭕", target, unassigned });
                }
            });
        }
        return out;
    }

    // What a Problem says about a ⭕ or 🗃️ linking a project or area outside Plainday's folders (outsideProblems)
    /**
     * @param {OutsideMark} l
     * @returns {string}
     */
    outsideText(l) {
        const { projects, archive } = this.systemFolders();
        const what = l.mark === "🗃️" ? "area" : "project";
        const time = l.unassigned ? "so its time is Unassigned" : "so none of its time counts toward it";
        return `has a ${l.mark} linking ${this.basename(l.target)}, which is outside ${projects} and ${archive}, ${time}: move the ${what} back into ${projects}`;
    }

    // What a Problem says about a ⭕ outside the periodic notes (strayMarkProblems), in a note filed in `project`
    // (null for none). Take it off, or, when it names another project, move the task there (Brian, OBS-233's test
    // round). A note in no project is filed with MoveToProject, unless it's in Archive, where no command works.
    /**
     * @param {StrayMark} l
     * @param {string | null} project
     * @param {ReportIndex} index
     * @returns {string}
     */
    strayMarkText(l, project, index) {
        const marks = l.marks.join(" and ");
        const head = `ends in a ${marks}, which says nothing outside a daily, weekly, monthly or yearly note`;
        if (!project) return `${head}. Take the ${marks} off${this.isArchived(l.path) ? "" : ", and file the note with MoveToProject"}`;
        const other = l.named.filter((p) => p !== project);
        if (!other.length) return `${head}. Take the ${marks} off`;
        return `${head}. Take the ${marks} off or move the task to the other ${other.every((p) => this.isAreaOnly(p, index)) ? "area" : "project"}`;
    }

    // A project or area whose `status` says it's finished, as AddTaskNote reads it; AddProjectLink's menu leaves it out
    /**
     * @param {string} path
     * @param {ReportIndex} index
     * @returns {boolean}
     */
    isFinishedProject(path, index) {
        return plainday?.AddTaskNote?.isFinished?.({ frontmatter: index?.props?.(path) ?? {} }) === true;
    }

    // Every subtask's day line that names another project than the task note or log it's a subtask of (OBS-233):
    // a task and everything under it share one project (Brian, 2026-11-02). A subtask is a top-level checklist
    // line with a task's ID (isTask) in a task note or log, or a nested task there that Schedule sent on its own
    // (isNestedSent, OBS-254), whose [>] line stays under its task (OBS-372); its day lines are the top-level
    // checklist lines with that ID in the periodic notes, each read as the report reads it (resolve). Listed when a
    // day line names another project, or none while its note is filed in one, or one while its note is in none (the
    // Inbox). Its time still counts where the line says (Brian, 2026-11-07). A task note or log in Archive is
    // compared too. [{ path, line, text, note, log, noteProject, lineProject, disputed }], line counted from 0;
    // `disputed`: the line also disagrees with itself, so its time counts nowhere (resolve's `conflict`).
    /**
     * @param {ReadNote[]} notes
     * @param {ReportIndex} index
     * @param {typeof TaskIds} T
     * @returns {SubtaskProject[]}
     */
    subtaskProjectProblems(notes, index, T) {
        const read = this.reader();
        const parent = (/** @type {string} */ path) => index.kind(path) === "other" && !this.counts(path, index) && (index.isTaskNote(path) || index.isLog(path));
        // A task's line: at the left edge, or in a task note or log (`own`) a nested task sent on its own
        const idIn = (/** @type {string[]} */ lines, /** @type {number} */ i, /** @type {boolean} */ own) => {
            const text = lines[i];
            if (!text.includes("^") || !(this.isTaskLine(text) || (own && T.isNestedSent(lines, i, read)))) return null;
            return T.idOf(text)?.toLowerCase() ?? null;
        };
        // The subtasks' IDs first, then every line with one of them, so the rest of the vault's IDs cost nothing
        const byId = /** @type {Map<string, { note: ReadNote, i: number, text: string, task: string }[]>} */ (new Map());
        for (const note of notes) {
            if (!parent(note.path)) continue;
            const lines = this.shown(note);
            lines.forEach((_, i) => { const id = idIn(lines, i, true); if (id) byId.set(id, []); });
        }
        if (!byId.size) return [];
        for (const note of notes) {
            const lines = this.shown(note), own = parent(note.path);
            lines.forEach((text, i) => {
                const id = idIn(lines, i, own);
                if (id && byId.has(id)) byId.get(id).push({ note, i, text, task: text.match(T.CHECKBOX)[1] });
            });
        }
        /** @type {SubtaskProject[]} */
        const out = [];
        for (const hits of byId.values()) {
            if (!T.isTask(hits, read)) continue;
            const notesOf = [...new Set(hits.filter((h) => parent(h.note.path)).map((h) => h.note.path))];
            for (const h of hits) {
                if (index.kind(h.note.path) === "other") continue;
                const lines = this.shown(h.note);
                const where = this.resolve((n) => lines[n], h.i, h.note.path, index, h.i);
                const lineProject = where.project ?? null;
                for (const path of notesOf) {
                    const noteProject = this.projectOfNote(path, index) ?? null;
                    if (noteProject !== lineProject) out.push({ path: h.note.path, line: h.i, text: h.text.trim(), note: path, log: index.isLog(path), noteProject, lineProject, disputed: !!where.conflict });
                }
            }
        }
        return out;
    }

    // A nested task: a checklist line nested under a task or event at the left edge (rule 5)
    /**
     * @param {string[]} lines
     * @param {number} i
     * @returns {boolean}
     */
    isNestedTask(lines, i) {
        if (!/^\s+[-*+]\s+\[.\]/.test(lines[i])) return false;
        const top = this.nestTop((n) => lines[n], i);
        return top !== i && this.indentWidth(lines[top]) === 0;
    }

    // Every nested task whose own note, the one its 📝 links, is filed in another project than its task (OBS-194): a
    // nested task shares its task's project, and so does its note. Its task's project is what the line at the top of
    // its nest says (resolve), or outside the periodic notes, its note's. Listed when its note is filed in another
    // project, or waits in the Inbox, while its task has a project; with none, it's like a line at the left edge
    // with a 📝 and no project, which nothing lists (rule 4). A note is one a change could move, in the system or in
    // Archive. A nested line Schedule sent on its own (OBS-254) is its subtask's line, compared as one.
    // [{ path, line, text, note, taskProject, noteProject }], line counted from 0.
    /**
     * @param {ReadNote[]} notes
     * @param {ReportIndex} index
     * @param {typeof TaskIds} T
     * @returns {NestedNote[]}
     */
    nestedNoteProblems(notes, index, T) {
        const read = this.reader(), { sign } = TimeReport.marked();
        /** @type {NestedNote[]} */
        const out = [];
        for (const note of notes) {
            if (!note.text.includes(sign)) continue;
            const lines = this.shown(note), kind = index.kind(note.path);
            lines.forEach((text, i) => {
                if (!text.includes(sign) || !this.isNestedTask(lines, i)) return;
                if (kind === "other" ? T.isNestedSent(lines, i, read) : T.isDayLine(lines, i, read)) return;
                const taskProject = this.lineProject(note, i, lines, index, false);
                if (!taskProject) return;
                const own = this.ownNote(this.lineLinks(this.classify(text).body), note.path, index)
                    .filter((p) => index.kind(p) === "other" && !this.counts(p, index) && !index.isInvoice(p) && !index.isTimesheet(p));
                for (const p of own) {
                    const noteProject = this.projectOfNote(p, index) ?? null;
                    if (noteProject === taskProject || (!noteProject && !index.inInbox(p))) continue;
                    out.push({ path: note.path, line: i, text: text.trim(), note: p, taskProject, noteProject });
                }
            });
        }
        return out;
    }

    // What a Problem says about a nested task whose note is filed in another project than its task
    // (nestedNoteProblems), opened and quoted like a subtask's day in another project. One fix: MoveToProject on the
    // note, into its task's project. A note in Archive, where no command works, is moved by hand.
    /**
     * @param {NestedNote} l
     * @param {ReportIndex} index
     * @returns {string}
     */
    nestedNoteText(l, index) {
        const name = (/** @type {string} */ p) => `[[${this.basename(p)}]]`;
        const filed = l.noteProject ? `is filed in ${name(l.noteProject)}` : `waits in ${this.inboxWords()}`;
        const fix = this.isArchived(l.note) ? `Move the note by hand: it's in ${this.archiveWords()}, where no command works`
            : `Run MoveToProject on the note and pick ${name(l.taskProject)}`;
        return `is nested under a task in ${name(l.taskProject)}, but its note ${name(l.note)} ${filed}. ${fix}`;
    }

    // What a Problem says about a subtask's day in another project than its note (subtaskProjectProblems), in Brian's
    // words from OBS-233's test round: the report opens it with "Project disagreement on" and quotes the line's title
    // (subtaskProjectLead), so it reads "`Send final copy` names and counts toward [[Kestrel]], but it's a subtask of
    // [[Write copy]], which is filed in [[Pinecrest]]. Choose one project …". One fix: AddProjectLink on a line, or
    // MoveToProject on the note, each of which changes the whole task. Where neither can, the line is set by hand
    // to what the note says: a note in Archive, where no command works, or filed in a finished project, which
    // isn't in their menus.
    /**
     * @param {SubtaskProject} l
     * @param {ReportIndex} index
     * @returns {string}
     */
    subtaskProjectText(l, index) {
        const name = (/** @type {string} */ p) => `[[${this.basename(p)}]]`;
        const it = l.log ? "log" : "note";
        const names = !l.lineProject ? "names no project, so it counts toward none"
            : l.disputed ? `names ${name(l.lineProject)} and another project, so it counts toward neither`
            : `names and counts toward ${name(l.lineProject)}`;
        const of = l.log ? `a follow-up from the log ${name(l.note)}` : `a subtask of ${name(l.note)}`;
        const filed = l.noteProject ? `which is filed in ${name(l.noteProject)}` : index.inInbox(l.note) ? `which waits in ${this.inboxWords()}` : "which is in no project";
        const set = !l.noteProject ? "Take the line's ⭕ off" : l.lineProject ? `Change the line's ⭕ to ${name(l.noteProject)}` : `Add [[${this.basename(l.noteProject)}|${this.linkMark(l.noteProject, index)}]] to the line`;
        const fix = this.isArchived(l.note) ? `${set} by hand: the ${it} is in ${this.archiveWords()}, where no command works`
            : l.noteProject && this.isFinishedProject(l.noteProject, index) ? `${set} by hand: a finished project isn't in AddProjectLink's menu`
            : `Choose one project by running AddProjectLink on one of its task lines or MoveToProject on the ${l.log ? "log" : "task note"}`;
        return `${names}, but it's ${of}, ${filed}. ${fix}`;
    }

    // Every task whose deadlines differ (OBS-233): the day each 🚩 at the end of its lines links (a link to a
    // day's note, as DueDate writes it, read by its name; its label isn't read), done, forwarded and canceled lines included, and
    // the `due` of each task note its 📝 links, in the system or Archive, when it reads as a date. A task's lines
    // are the ones DueDate writes (TaskChange.find with `family: false`): the top-level checklist lines joined
    // by a task's ID (isTask) and by the note their 📝 links, until nothing new turns up. A note joins its lines
    // when a change could move it (a task note, log or plain note in the system), or when it's a task note
    // anywhere else. A subtask keeps its own deadline, so its lines are a task of their own, and so is a line
    // with neither an ID nor a 📝, which can hold two 🚩. A nested task keeps its own too (OBS-194): its line is
    // read when it has a 🚩 or a 📝, and joins other lines by its 📝 alone, or, for one Schedule sent on its own
    // (OBS-254), by its subtask's ID as well.
    // [{ key, lines, at, dates: [{ date, where: [{ path, line } | { path, due: true }] }], projects }]: `lines` the
    // task's lines with a 🚩, `at` the first of them in each note, where the Problem goes.
    /**
     * @param {ReadNote[]} notes
     * @param {ReportIndex} index
     * @param {typeof TaskIds} T
     * @returns {Deadline[]}
     */
    deadlineProblems(notes, index, T) {
        const read = this.reader(), { sign } = TimeReport.marked();
        // Only a line with a 📝 or a 🚩 can date a task or join it to a note, or one whose title is wrapped in a link,
        // which follows a time. A line with only an ID joins nothing its ID doesn't, so it's only kept by its ID.
        // The rest are left before anything is read: a report reads every line of the vault.
        const marked = (/** @type {string} */ text) => text.includes("🚩") || text.includes(sign) || /all day|\d:\d\d\s?[ap]m/i.test(text);
        const hits = /** @type {DeadlineHit[]} */ ([]), byId = /** @type {Map<string, DeadlineHit[]>} */ (new Map());
        for (const note of notes) {
            const lines = this.shown(note), kind = index.kind(note.path);
            lines.forEach((text, i) => {
                const nested = !this.isTaskLine(text);
                if (nested && !((text.includes("🚩") || text.includes(sign)) && this.isNestedTask(lines, i))) return;
                const sent = nested && (kind === "other" ? T.isNestedSent(lines, i, read) : T.isDayLine(lines, i, read));
                const flagged = marked(text), id = text.includes("^") && (!nested || sent) ? T.idOf(text)?.toLowerCase() ?? null : null;
                if ((!flagged && !id) || this.eventKind(text) !== null) return;
                const h = /** @type {DeadlineHit} */ ({ note, path: note.path, line: i, text: text.trim(), task: text.match(T.CHECKBOX)[1], id });
                if (id) { if (!byId.has(id)) byId.set(id, []); byId.get(id).push(h); }
                if (flagged) hits.push(h);
            });
        }
        // The task's lines, joined until nothing new turns up: a line with its task's ID, and with each note its 📝
        // links (or its title's link) when a change could move that note, or it's a task note anywhere else
        const up = /** @type {Map<DeadlineHit | string, DeadlineHit | string>} */ (new Map());
        /** @param {DeadlineHit | string} k */
        const root = (k) => { let r = k; while (up.has(r) && up.get(r) !== r) r = up.get(r); up.set(k, r); return r; };
        /** @type {(a: DeadlineHit | string, b: DeadlineHit | string) => void} */
        const join = (a, b) => { const ra = root(a), rb = root(b); if (ra !== rb) up.set(ra, rb); };
        const joins = (/** @type {string} */ p) => index.kind(p) === "other" && (index.inSystem(p)
            ? !this.counts(p, index) && !index.isInvoice(p) && !index.isTimesheet(p)
            : index.isTaskNote(p) && !index.isLog(p));
        // A task's ID on each side: one a sent line there carries, as DueDate's search reads the system's alone
        const task = /** @type {Map<string, boolean>} */ (new Map());
        /** @type {(id: string, side: string) => boolean} */
        const isTask = (id, side) => {
            const k = `${side}:${id}`;
            if (!task.has(k)) task.set(k, T.isTask(byId.get(id).filter((x) => this.isArchived(x.path) === (side === "archive")), read));
            return task.get(k);
        };
        // DueDate never reads a line in Archive, so lines there join only each other: a task of the system's lines
        // and one of Archive's, compared each on its own, the same task note's `due` included in both
        for (const h of hits) {
            h.links = this.lineLinks(this.classify(h.text).body);
            h.own = [...h.links.notes, ...(h.links.title ? [h.links.title] : [])]
                .map((l) => (this.isDateLink(l.target, read) ? null : index.linkDest(l.target, h.path))).filter((p) => p && joins(p));
            const side = this.isArchived(h.path) ? "archive" : "system";
            up.set(h, h);
            if (h.id && isTask(h.id, side)) join(h, `${side}:id:${h.id}`);
            for (const p of h.own) join(h, `${side}:note:${p}`);
        }
        // A 🚩's day, by its note's name (OBS-297)
        const day = (/** @type {string} */ target) => { const p = read(target); return p?.unit === "day" ? p.date : null; };
        // A task note's `due` from its text when the report read it, as it is now: the cache can be a moment
        // behind DueDate's write in an open note
        const textOf = /** @type {Map<string, string>} */ (new Map(notes.map((n) => [n.path, n.text])));
        const tasks = /** @type {Map<DeadlineHit | string, { hits: DeadlineHit[], lines: DeadlineHit[], notes: Set<string> }>} */ (new Map());
        for (const h of hits) {
            const r = root(h);
            if (!tasks.has(r)) tasks.set(r, { hits: [], lines: [], notes: new Set() });
            const t = tasks.get(r);
            t.hits.push(h);
            h.flags = h.links.due.map((l) => day(l.target)).filter(Boolean);
            if (h.flags.length) t.lines.push(h);
            for (const p of h.own) t.notes.add(p);
        }
        /** @type {Deadline[]} */
        const out = [];
        for (const t of tasks.values()) {
            if (!t.lines.length) continue;
            const dates = /** @type {Map<string, DeadlineWhere[]>} */ (new Map());
            /** @type {(date: string, where: DeadlineWhere) => void} */
            const add = (date, where) => { if (!dates.has(date)) dates.set(date, []); dates.get(date).push(where); };
            for (const l of t.lines) for (const d of new Set(l.flags)) add(d, { path: l.path, line: l.line });
            const dues = [...t.notes].filter((p) => (index.inSystem(p) || this.isArchived(p)) && index.isTaskNote(p) && !index.isLog(p) && !this.counts(p, index));
            for (const p of dues) {
                const d = textOf.has(p) ? this.dueIn(textOf.get(p)) : this.dueDay(index.props(p)?.due);
                if (d) add(d, { path: p, due: true, odd: textOf.has(p) && !this.plainDue(textOf.get(p), d) });
            }
            if (dates.size < 2) continue;
            // The projects its lines count toward, those with only its ID included, and its task notes'
            const all = new Set(t.hits);
            for (const h of t.hits) {
                const side = this.isArchived(h.path) ? "archive" : "system";
                if (h.id && isTask(h.id, side)) for (const x of byId.get(h.id)) if (this.isArchived(x.path) === (side === "archive")) all.add(x);
            }
            const projects = /** @type {Set<string>} */ (new Set());
            for (const h of all) { const p = this.lineProject(h.note, h.line, this.shown(h.note), index, false); if (p) projects.add(p); }
            for (const p of dues) { const q = this.projectOfNote(p, index); if (q) projects.add(q); }
            const at = /** @type {DeadlineHit[]} */ ([]), seen = /** @type {Set<string>} */ (new Set());
            for (const l of t.lines) if (!seen.has(l.path)) { seen.add(l.path); at.push(l); }
            const where = (/** @type {DeadlineHit} */ l) => ({ path: l.path, line: l.line, text: l.text });
            out.push({ key: `${at[0].path}\n${at[0].line}`, lines: t.lines.map(where), at: at.map(where), dates: [...dates].sort(([a], [b]) => a.localeCompare(b)).map(([date, w]) => ({ date, where: w })), projects: [...projects] });
        }
        return out;
    }

    // A `due` property's day, YYYY-MM-DD, or null when it isn't one: empty, a list, or text (OBS-233)
    /**
     * @param {unknown} value
     * @returns {string | null}
     */
    dueDay(value) {
        return Array.isArray(value) ? null : this.isoDate(value);
    }

    // A note's `due` from its text: read with Obsidian's own parser where it's loaded, as the cache reads it, and
    // else (the demo's render) for the usual shapes: one `due:` line whose value is a day, quoted or not, a
    // comment after it aside. Null for anything else, a list included.
    /**
     * @param {string} text
     * @returns {string | null}
     */
    dueIn(text) {
        const raw = String(text ?? "");
        if (getFrontMatterInfo && parseYaml) {
            try {
                const info = getFrontMatterInfo(raw);
                return info.exists ? this.dueDay(/** @type {(yaml: string) => Record<string, unknown> | null} */ (parseYaml)(info.frontmatter)?.due) : null;
            } catch {
                return null;
            }
        }
        const lines = raw.split("\n").map((l) => l.replace(/\r$/, ""));
        if (lines[0]?.trimEnd() !== "---") return null;
        const end = lines.findIndex((l, i) => i > 0 && l.trimEnd() === "---");
        const due = lines.slice(1, Math.max(end, 1)).filter((l) => /^due\s*:/.test(l));
        if (end === -1 || due.length !== 1 || !/^due\s*:(?:\s|$)/.test(due[0])) return null;
        const value = due[0].replace(/^due\s*:/, "").replace(/\s+#.*$/, "").trim().replace(/^(["'])(.*)\1$/, "$2");
        return value ? this.dueDay(value) : null;
    }

    // Whether DueDate can write `text`'s `due` (one plain `due:` line, as the Task template writes it): DueDate's own
    // test where it's loaded, else the same shapes by hand. A `due` written another way is set by hand.
    /**
     * @param {string} text
     * @param {string} date
     * @returns {boolean}
     */
    plainDue(text, date) {
        const own = plainday?.DueDate?.constructor?.withDue;
        if (own) return own(String(text), date) !== null;
        const lines = String(text).split("\n").map((l) => l.replace(/\r$/, ""));
        const end = lines.findIndex((l, i) => i > 0 && /^---[ \t]*$/.test(l));
        const props = end > 0 && /^---[ \t]*$/.test(lines[0]) ? lines.slice(1, end) : [];
        const keys = props.filter((l) => /^\s*["']?due["']?\s*:/.test(l));
        return keys.length === 1 && /^due:\s*(?:\d{4}-\d{2}-\d{2}|"\d{4}-\d{2}-\d{2}"|'\d{4}-\d{2}-\d{2}')\s*$/.test(keys[0]);
    }

    // What a Problem says about a task whose deadlines differ (deadlineProblems): its dates and DueDate, not where each
    // one is (Brian, OBS-233's test round: setting a new deadline is the fix, so the task's dates are enough). What
    // DueDate can't change is said: a note in Archive, and a `due` written another way than DueDate writes it
    /**
     * @param {Deadline} t
     * @returns {string}
     */
    deadlineText(t) {
        const whose = (/** @type {string} */ p) => { const n = this.basename(p); return `${n}${n.endsWith("s") ? "'" : "'s"} \`due\``; };
        const and = (/** @type {string[]} */ xs) => (xs.length > 1 ? `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}` : xs[0]);
        const dates = and([...new Set(t.dates.map(({ date }) => date))].sort().map((d) => this.shortDate(d)));
        const archived = and([...new Set(t.dates.flatMap(({ where }) => where.map((w) => w.path)).filter((p) => this.isArchived(p)))].map((p) => `[[${this.basename(p)}]]`));
        const odd = [...new Set(t.dates.flatMap(({ where }) => where.filter((w) => w.odd && !this.isArchived(w.path)).map((w) => w.path)))];
        const head = `belongs to a task whose deadlines differ, ${dates}`;
        // DueDate runs only on a line in the system
        const live = t.dates.some(({ where }) => where.some((w) => !w.due && !this.isArchived(w.path)));
        if (!live) return `${head}: change ${archived} by hand, since DueDate doesn't change a note in ${this.archiveWords()}`;
        const then = [
            ...(archived ? [`change ${archived} by hand, since DueDate doesn't change a note in ${this.archiveWords()}`] : []),
            ...(odd.length ? [`set ${and(odd.map(whose))} by hand, since DueDate doesn't change a \`due\` written another way than \`due:\` and a date`] : []),
        ];
        return `${head}: run DueDate on any of its lines to give it one${then.length ? `, then ${then.join(", and ")}` : ""}`;
    }

    // The project or area a note's folder puts it in: for a project or area's own note, the one above
    /**
     * @param {string} path
     * @param {ReportIndex} index
     * @returns {string | null}
     */
    folderProject(path, index) {
        let dir = this.dirname(path);
        if (this.basename(dir) === this.basename(path)) dir = this.dirname(dir);
        return this.nearestProjectFolder(dir, path, index, (p) => this.counts(p, index));
    }

    // Every note in Projects or the Inbox whose `parent` names another project or area than its folder does
    // (rule 15), on the notes of both: { project, kind: "parent", only: "project", path, named, folder }. A
    // note with no `parent` isn't compared, nor is one that names no project, an invoice, a timesheet
    // or anything in Archive, where a note's `parent` is left as it was on purpose.
    /**
     * @param {ReportIndex} index
     * @returns {ProjectProblem[]}
     */
    parentProblems(index) {
        /** @type {ProjectProblem[]} */
        const out = [];
        for (const path of index.paths()) {
            const named = this.isArchived(path) ? null : this.areaProject(path, index, (p) => this.counts(p, index));
            if (!named || index.isInvoice(path) || index.isTimesheet(path) || index.kind(path) !== "other" || !index.inSystem(path)) continue;
            const folder = this.folderProject(path, index);
            if (named === folder) continue;
            for (const project of [folder, named]) if (project) out.push({ project, kind: "parent", only: "project", path, named, folder });
        }
        return out;
    }

    // Every project or area note in Projects or Archive whose folder has another name and no note of its
    // own name (OBS-360): a rename done on one side only. Its folder then holds no project, so the menus
    // leave the project out, and the notes in the folder are filed under the project or area above
    // (`above`). On the note and on that one: { project, kind: "folderName", only: "project", path,
    // folderName, above, area }. A note at the top of Projects or Archive isn't listed, nor one in a folder
    // that has a note of its own name (a project note filed in another project as a plain note) or in a
    // logs folder.
    /**
     * @param {ReportIndex} index
     * @returns {ProjectProblem[]}
     */
    folderNameProblems(index) {
        const { projects, archive } = this.systemFolders();
        const counts = (/** @type {string} */ p) => this.counts(p, index);
        /** @type {ProjectProblem[]} */
        const out = [];
        for (const path of index.paths()) {
            if (!counts(path)) continue;
            const dir = this.dirname(path);
            if (dir === projects || dir === archive || !(this.inFolder(dir, projects) || this.inFolder(dir, archive))) continue;
            const folderName = this.basename(dir);
            if (folderName === this.basename(path) || index.exists(`${dir}/${folderName}.md`) || this.inLogsFolder(path)) continue;
            const above = this.nearestProjectFolder(this.dirname(dir), path, index, counts);
            const area = this.isAreaOnly(path, index);
            for (const project of [path, above]) if (project) out.push({ project, kind: "folderName", only: "project", path, folderName, above, area });
        }
        return out;
    }

    // Same answers as appIndex, from [{ path, tags, parent, props }] (tags as Obsidian collects them,
    // frontmatter and inline; props is the frontmatter, for rate and caps). `area` stands in for
    // `parent` on a note that has none, as in an older note's frontmatter. `kind`, `inSystem` and `inInbox`
    // say what a path is; by default a note in the Planner's folders is periodic, every note is in the
    // system, and the Inbox is the folder Settings → Plainday → Folders names (OBS-283).
    /**
     * @param {IndexNote[]} notes
     * @param {{ kind?: (path: string) => string, inSystem?: (path: string) => boolean, inInbox?: (path: string) => boolean, own?: (path: string) => boolean }} [options]
     * @returns {ReportIndex}
     */
    makeIndex(notes, {
        kind = (path) => TimeReport.PLANNER_KIND[/** @type {"days" | "weeks" | "months" | "years"} */ (path.match(/(?:^|\/)Planner\/(days|weeks|months|years)\/[^/]+$/)?.[1])] ?? "other",
        inSystem = () => true,
        inInbox = (path) => this.inFolder(path, this.systemFolders().inbox),
        own = () => true,
    } = {}) {
        const byPath = /** @type {Map<string, IndexNote>} */ (new Map(notes.map((n) => [n.path, n])));
        const byLower = /** @type {Map<string, string>} */ (new Map());
        for (const n of notes) {
            const key = n.path.replace(/\.md$/, "").toLowerCase();
            byLower.set(key, n.path);
        }
        /** @type {(path: string, tag: string) => boolean} */
        const tagged = (path, tag) => /** @type {unknown[]} */ ([]).concat(byPath.get(path)?.tags ?? []).some((t) => String(t).replace(/^#/, "").toLowerCase() === tag);
        return {
            exists: (path) => byPath.has(path),
            isProject: (path) => tagged(path, "project") && own(path),
            isArea: (path) => tagged(path, "area") && own(path),
            isInvoice: (path) => tagged(path, "invoice") && own(path),
            isTimesheet: (path) => tagged(path, "timesheet") && own(path),
            isTaskNote: (path) => tagged(path, "task"),
            isLog: (path) => this.inLogsFolder(path) || tagged(path, "log"),
            kind,
            inSystem,
            inInbox,
            outside: (path) => (tagged(path, "project") || tagged(path, "area")) && !own(path),
            paths: () => notes.map((n) => n.path).filter(own),
            parentLink: (path) => {
                const n = byPath.get(path);
                return n ? this.firstLink(n.parent) ?? this.firstLink(n.area) : null;
            },
            props: (path) => byPath.get(path)?.props ?? {},
            linkDest: (linktext) => {
                const want = linktext.replace(/\.md$/, "").toLowerCase();
                if (byLower.has(want)) return byLower.get(want);
                const hits = notes.filter((n) => n.path.replace(/\.md$/, "").toLowerCase().endsWith(`/${want}`));
                return hits.sort((a, b) => a.path.length - b.path.length)[0]?.path ?? null;
            },
        };
    }

    // ---------------------------------------------------------------- the model

    // Projects, the Inbox and the archive, as Settings → Plainday → Folders has them (OBS-283)
    /** @returns {{ projects: string, inbox: string, archive: string }} */
    systemFolders() {
        return plainday?.Settings?.get?.()?.folders ?? TimeReport.FOLDERS;
    }

    // Whether `path` is inside `folder`, a vault path with no slash at its end
    /**
     * @param {string} path
     * @param {string} folder
     * @returns {boolean}
     */
    inFolder(path, folder) {
        return !!path && !!folder && path.startsWith(`${folder}/`);
    }

    /**
     * @param {string} path
     * @returns {boolean}
     */
    isArchived(path) {
        return this.inFolder(path, this.systemFolders().archive);
    }

    // The Inbox and the archive in a message, as they're set: "the Inbox" while it's called Inbox, else
    // its folder ("Waiting"); the archive's folder ("Archive", "Old")
    /** @returns {string} */
    inboxWords() {
        const inbox = this.systemFolders().inbox;
        return inbox === TimeReport.FOLDERS.inbox ? "the Inbox" : inbox;
    }

    /** @returns {string} */
    archiveWords() {
        return this.systemFolders().archive;
    }

    // Whether a note sits in a project's or area's logs folder, which makes it a log, as AddTaskNote says
    // (AddTaskNote.isLog). Where AddTaskNote isn't loaded (the demo's render), a log is known by its tag.
    /**
     * @param {string} path
     * @returns {boolean}
     */
    inLogsFolder(path) {
        return plainday?.AddTaskNote?.isLogsFolderName?.(this.basename(this.dirname(path))) === true;
    }

    // A property's date as YYYY-MM-DD ("2026-09-30", "2026-09-30T09:00", a Date), a real day only, or null
    /**
     * @param {unknown} value
     * @returns {string | null}
     */
    isoDate(value) {
        const m = (typeof /** @type {Date} */ (value)?.toISOString === "function" ? /** @type {Date} */ (value).toISOString() : String(value ?? "")).trim().match(/^(\d{4})-(\d{2})-(\d{2})(?:$|T)/);
        if (!m) return null;
        const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
        return d.toISOString().slice(0, 10) === `${m[1]}-${m[2]}-${m[3]}` ? d.toISOString().slice(0, 10) : null;
    }

    // A frontmatter number: 100, "100", "$1,250.00"; else null
    /**
     * @param {unknown} value
     * @returns {number | null}
     */
    number(value) {
        const n = typeof value === "number" ? value : parseFloat(String(value ?? "").replace(/[$,\s]/g, ""));
        return Number.isFinite(n) && n > 0 ? n : null;
    }

    /**
     * @param {Record<string, unknown>} props
     * @param {string} name
     * @returns {unknown}
     */
    prop(props, name) {
        const key = Object.keys(props ?? {}).find((k) => k.toLowerCase() === name);
        return key ? props[key] : undefined;
    }

    // notes: [{ date: "YYYY-MM-DD", path, text }]. With `now` ({ date, minutes }), entries and events
    // that haven't ended yet are left out, and don't overlap anything; without it everything counts.
    // `checked` is every note whose lines the own-note check reads (taskNotes), `notes` by default.
    /**
     * @param {DayNote[]} notes
     * @param {ReportIndex} index
     * @param {{ now?: { date: string, minutes: number } | null, checked?: ReadNote[] }} [options]
     * @returns {Model}
     */
    build(notes, index, { now = null, checked = notes } = {}) {
        // The week settings are read again for each report
        /** @type {Calendar | null} */
        this.cal = null;
        /** @type {Entry[]} */
        const entries = [];
        /** @type {Entry[]} */
        const billed = [];       // the entries as Billing read them before OBS-213, for matching billed rows (see below)
        /** @type {ReportEvent[]} */
        const events = [];       // every timed event line
        /** @type {Problem[]} */
        const problems = [];
        const day = (/** @type {string} */ date) => Date.UTC(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8, 10)) / 864e5;
        const ended = (/** @type {{ date: string, end: number }} */ e) => !now || day(e.date) * 1440 + e.end <= day(now.date) * 1440 + now.minutes;
        // A line that disagrees with itself (resolve's `conflict`), or time under a sub-task: its time
        // counts nowhere and isn't billed, and a billed row on it says so. Nothing decides between two
        // projects (Brian, 2026-10-28), archived or not, so archiving a project never moves time.
        /** @type {Set<Entry>} */
        const disputed = new Set();
        // `billingEntries` are the entries as read before OBS-213: Billing matches a billed row to the
        // entry it billed among them, so a billed row reads exactly as it always did. An
        // archived entry with a live project further on is there as a copy on that project, `report`
        // naming the report's entry; one with no live project isn't there.
        /** @type {(e: Entry, where: Place) => Entry | null} */
        const forBilling = (e, where) => (!where.archived ? e : where.live ? { ...e, project: where.live, report: e } : null);
        for (const n of notes) {
            const parsed = this.parseNote(n.text, n.date);
            // An archived project's time stays in every report, and its Problems are listed like any
            // project's (OBS-213); `archived` marks its entries, which are never billed
            const lineAt = (/** @type {number} */ k) => parsed.visible[k];
            const place = (/** @type {number | null} */ top) => (top === null ? TimeReport.NO_PLACE : this.resolve(lineAt, top, n.path, index, top));
            for (const e of parsed.entries) {
                e.path = n.path;
                const where = place(e.top);
                e.project = where.project;
                const b = forBilling(e, where);
                if (where.archived) e.archived = true;
                entries.push(e);
                if (b) billed.push(b);
                if (where.conflict || e.subTask) disputed.add(e);
            }
            for (const p of parsed.problems) {
                // The sync writes events months ahead: what's wrong with one waits until it has started
                if (p.start !== undefined && now && day(p.date) * 1440 + p.start > day(now.date) * 1440 + now.minutes) continue;
                p.path = n.path;
                p.projects = [place(p.top).project];
                problems.push(p);
            }
            // A busy event with an end line and no entries of its own counts once it has ended: its
            // span is an entry like any other, on the project its line resolves to, else Unassigned
            for (const ev of parsed.events) {
                ev.path = n.path;
                const where = place(ev.top);
                ev.project = where.project;
                ev.archived = where.archived;
                events.push(ev);
                if (ev.end !== null && !ev.free && !ev.ranges && ended(ev)) {
                    const entry = this.eventEntry(ev);
                    entries.push(entry);
                    const b = where.archived ? (where.live ? { ...this.eventEntry({ ...ev, project: where.live, archived: false }), report: entry } : null) : entry;
                    if (b) billed.push(b);
                    if (where.conflict || ev.subTask) disputed.add(entry);
                }
            }
        }
        for (const e of disputed) e.disputed = true;
        for (const b of billed) if (disputed.has(b.report ?? b)) b.disputed = true;

        // Overlaps, across every project and across midnight; an event's span overlaps like an entry's
        // A tie keeps note order, archived or not, so archiving a project rewords no overlap
        const timeline = entries.map((e) => ({ e, from: day(e.date) * 1440 + e.start, to: day(e.date) * 1440 + e.end }))
            .sort((a, b) => a.from - b.from || a.to - b.to);
        /** @type {{ e: Entry, from: number, to: number } | null} */
        let latest = null;
        for (const t of timeline) {
            if (latest && t.from < latest.to) {
                const other = latest.e;
                const where = other.date === t.e.date ? `line ${other.line}` : `${this.shortDate(other.date)} line ${other.line}`;
                problems.push({
                    date: t.e.date, line: t.e.line, path: t.e.path, kind: "overlap",
                    message: `overlaps ${other.startText ? "the event " : ""}${this.formatTime(other.start)} - ${this.formatTime(other.end)} (${where})`,
                    text: t.e.startText ? t.e.text : `- ${this.formatTime(t.e.start)} - ${this.formatTime(t.e.end)}`,
                    projects: [t.e.project, other.project].filter(Boolean).length ? [t.e.project, other.project] : [null],
                    // The entry it overlaps, so a timesheet can mark both rows (OBS-132)
                    other: { path: other.path, line: other.line },
                });
            }
            if (!latest || t.to > latest.to) latest = t;
        }

        // Parent projects. A loop (A inside B inside A, through two archived projects' `parent`s) is cut
        // where it closes.
        /** @type {Map<string, string | null>} */
        const parent = new Map();
        /** @type {ProjectProblem[]} */
        const projectProblems = [];
        /** @param {string | null} p */
        const addChain = (p) => {
            const path = [];
            while (p && !parent.has(p)) {
                // An archived sub-project stays under its live parent, whose total and hours cap count it
                // (Brian, 2026-10-28); Billing's scope leaves it out, so it's never invoiced.
                const up = this.parentProject(p, index);
                if (up && (up === p || path.includes(up))) {
                    parent.set(p, null);
                    projectProblems.push({ project: p, parent: up });
                    return;
                }
                parent.set(p, up);
                path.push(p);
                p = up;
            }
        };
        // The entries that count: every one but a disputed line's
        const kept = entries.filter((e) => !disputed.has(e));
        for (const e of kept) addChain(e.project);
        for (const e of billed) addChain(e.project);
        for (const p of problems) p.projects.forEach(addChain);

        // Lines that disagree with themselves, time or no time: said on each project they name
        for (const r of this.ownNoteProblems(checked, index)) {
            addChain(r.project);
            projectProblems.push(r);
        }
        // A chain can also close into a loop found earlier from another start
        for (const p of [...parent.keys()]) {
            /** @type {Set<string>} */
            const seen = new Set();
            for (let up = p; up; up = parent.get(up)) {
                if (seen.has(up)) {
                    projectProblems.push({ project: up, parent: parent.get(up) });
                    parent.set(up, null);
                    break;
                }
                seen.add(up);
            }
        }

        // Per project: its money (moneyOf), and how far up its `rate_type` came from
        /** @type {Map<string, Money>} */
        const money = new Map();
        /** @type {Map<string, number>} */
        const typed = new Map();     // project → how far up its `rate_type` came from (0: its own), or -1 for none
        for (const p of parent.keys()) {
            const m = this.moneyOf(p, index);
            money.set(p, m.money);
            typed.set(p, m.typedAt);
            for (const message of m.problems) projectProblems.push({ project: p, message });
        }

        // Entries that haven't ended yet aren't work yet: out of hours and Earned alike
        const over = (/** @type {Entry} */ e) => day(e.date) * 1440 + e.end <= day(now.date) * 1440 + now.minutes;
        const counted = now ? kept.filter(over) : kept;
        const billingEntries = now ? billed.filter(over) : billed;

        // Billable or not, decided once here rather than in `totals`, which is also called without a
        // `money` map. `free` stays exactly what it always was: the 🆓 typed on the entry.
        for (const e of [...counted, ...billingEntries]) e.billable = !e.free && !!e.project && money.get(e.project)?.type !== "non-billable";

        // A project with time on it and no `rate_type` anywhere up its chain bills by default, since
        // the alternative is invoicing nothing and never noticing. Say so, so it's set rather than assumed.
        const worked = new Set(counted.map((e) => e.project).filter(Boolean));
        for (const p of [...worked].sort()) {
            const m = money.get(p) ?? /** @type {Partial<Money>} */ ({});
            const ownRate = this.number(this.prop(index.props?.(p) ?? {}, "rate")) !== null;
            if (!m.type) projectProblems.push({ project: p, message: "has no `rate_type`, so its time counts as billable; set one (`hourly`, `flat`, `non-billable`)" });
            // An own `rate` under a non-billable parent earns nothing and now bills nothing either
            else if (m.type === "non-billable" && ownRate && typed.get(p) > 0) {
                projectProblems.push({ project: p, message: "has its own `rate` but inherits `non-billable`, so its time counts as 🆓; give it a `rate_type` of its own" });
            }
            // An area's time is its own unless it says otherwise, so a `rate` alone making it billable is
            // likely a mistake: a rate meant to value its time takes `rate_type: non-billable` (OBS-156)
            else if (this.isAreaOnly(p, index) && ownRate && typed.get(p) === -1) {
                projectProblems.push({ project: p, message: "has a `rate` and no `rate_type`, so its time counts as billable; set one (`hourly`, or `non-billable` to value its time without billing it)" });
            }
        }

        problems.sort((a, b) => a.date.localeCompare(b.date) || a.line - b.line);
        // Areas, whose notes report by month (OBS-133)
        const areas = new Set([...parent.keys()].filter((p) => this.isAreaOnly(p, index)));
        return { entries: counted, billingEntries, disputed: now ? [...disputed].filter(over) : [...disputed], problems, parent, projectProblems, money, events, areas };
    }

    // A project's money: `rate` and `rate_type`, each from the project or else its nearest parent that
    // has one (archived parents count here), the hourly rate that Earned uses, the rate that values a
    // non-billable note's time (`invest`, OBS-156), a Rate label, the cap, a flat fee and when it was
    // earned. { money, typedAt (how far up `rate_type` came from: 0 its own, -1 none), problems }.
    // Invoice reads a flat fee with it too.
    /**
     * @param {string} p
     * @param {ReportIndex} index
     * @returns {{ money: Money, typedAt: number, problems: string[] }}
     */
    moneyOf(p, index) {
        /** @type {string[]} */
        const problems = [];
        const set = (/** @type {unknown} */ v) => v !== undefined && v !== null && String(v).trim() !== "";
        // Its properties and those of the projects above it, nearest first
        /** @type {Record<string, unknown>[]} */
        const chain = [];
        /** @type {Set<string>} */
        const seen = new Set();
        for (let up = p; up && !seen.has(up); up = this.parentProject(up, index)) {
            seen.add(up);
            chain.push(index.props?.(up) ?? {});
        }
        // Where a property is first set, from `from` up, or -1; and the `rate_type` that applies there
        /** @type {(name: string, from?: number) => number} */
        const at = (name, from = 0) => chain.findIndex((props, k) => k >= from && set(this.prop(props, name)));
        const typeOf = (/** @type {number} */ from) => { const k = at("rate_type", from); return k === -1 ? null : String(this.prop(chain[k], "rate_type")).trim().toLowerCase(); };
        const typeAt = at("rate_type");
        let rateAt = at("rate");
        let type = typeOf(0);
        // A rate set on a non-billable note values its time (OBS-156), down to its non-billable
        // sub-projects; a sub-project that bills never bills at it, and has no rate unless it sets one
        const valued = rateAt !== -1 && typeOf(rateAt) === "non-billable";
        if (valued && type !== "non-billable") rateAt = -1;
        const rateRaw = rateAt === -1 ? undefined : this.prop(chain[rateAt], "rate");
        const amount = rateRaw === undefined ? null : this.number(rateRaw);
        if (!type && amount !== null) type = "hourly";
        // An area is someone's own time unless it says otherwise: with neither `rate` nor
        // `rate_type` it's non-billable, and isn't asked for one (OBS-51)
        if (!type && amount === null && this.isAreaOnly(p, index)) type = "non-billable";
        const rate = type === "hourly" ? amount : null;
        // The rate that puts a value on a non-billable note's time: never its client parent's
        const invest = type === "non-billable" && valued && amount !== null ? amount : null;
        if (rateRaw !== undefined && amount === null && rateAt === 0) {
            problems.push(`has a \`rate\` that isn't a positive number (${String(rateRaw).slice(0, 20)}), so it has no Earned`);
        } else if (type === "hourly" && amount === null && rateRaw === undefined) {
            problems.push("is hourly but has no `rate`, so it has no Earned");
        }
        const dollars = amount === null ? "" : this.money(Math.round(amount * 100)).replace(/\.00$/, "");
        // A flat fee is a `rate` set where `flat` applies: never an hourly parent's rate
        const flatFee = type === "flat" && amount !== null && typeOf(rateAt) === "flat";
        const label = !type ? "" : type === "hourly" ? (dollars ? `${dollars}/hr` : "hourly")
            : type === "flat" ? (flatFee ? `${dollars} flat` : "flat")
            : invest !== null ? `${dollars}/hr ${type}` : type;
        const props = index.props?.(p) ?? {};
        const maxHours = this.number(this.prop(props, "max_hours"));
        const contract = this.number(this.prop(props, "contract_max"));
        const cap = maxHours ?? (contract !== null && rate ? contract / rate : null);
        // A flat fee, on the note that sets it: a sub-project inside a flat project is part of its fee
        const fee = flatFee && rateAt === 0 ? amount : null;
        // The day a flat fee was earned, until a flat fee can be invoiced (OBS-165): `earned` on the
        // note that sets the fee, which Invoice writes when run on a flat project
        /** @type {string | null} */
        let earned = null;
        if (set(this.prop(props, "earned"))) {
            const raw = this.prop(props, "earned");
            if (fee === null) problems.push(type === "flat" ? "has an `earned` day, but its flat fee is set above it, so the day goes there" : "has an `earned` day but no flat fee of its own, so it counts for nothing");
            else {
                earned = this.isoDate(raw);
                if (!earned) problems.push(`has an \`earned\` that isn't a date (${String(raw).slice(0, 20)}), so its fee isn't counted as earned`);
            }
        }
        return { money: { rate, type, label, capMinutes: cap === null ? null : Math.round(cap * 60), invest, fee, earned }, typedAt: typeAt, problems };
    }

    // Invoice notes as Billing reads them, in number order, then path, so the first invoice to bill an entry
    // is always the same one, whatever order the vault lists its files in
    /**
     * @param {InvoiceNote[]} notes
     * @param {ReportIndex} index
     * @param {Billing} billing
     * @returns {Invoice[]}
     */
    readBilled(notes, index, billing) {
        return notes.map((n) => billing.readInvoice(n, this, index))
            .sort((a, b) => a.number.localeCompare(b.number, undefined, { numeric: true }) || a.path.localeCompare(b.path));
    }

    // Invoice notes (OBS-5): read them, keep what they billed on the model for the timesheets, and
    // list on the project's own note (never on weekly, monthly or yearly notes) an invoice whose billed
    // entries changed since it was made (a draft's too, which says to rebuild it, OBS-143), an entry on
    // two invoices, and an invoice whose Billed entries can't be read, unless its project is archived
    // (OBS-359). `notes` are [{ path, props, text }];
    // `billing` is a Billing.
    /**
     * @param {Model} model
     * @param {InvoiceNote[]} notes
     * @param {ReportIndex} index
     * @param {Billing} billing
     * @returns {Model}
     */
    attachBilling(model, notes, index, billing) {
        const invoices = this.readBilled(notes, index, billing);
        const ledger = billing.ledger(invoices);
        const { byInvoice } = /** @type {{ byInvoice: Map<Invoice, BilledChange[]> }} */ (billing.invoiceChanges(model, this, index, ledger));
        model.billing = { billing, invoices, ledger, index, byInvoice };
        for (const invoice of invoices) {
            if (invoice.status === "canceled") continue;
            // Nothing says whose bill it is: its rows still mark their entries as billed, so it's listed
            // on each project they bill. It stops nothing: Billing treats it as covering every project.
            if (!invoice.project) {
                for (const project of /** @type {string[]} */ (billing.rowProjects(invoice, model, this, index))) model.projectProblems.push({ project, only: "project", invoice, noProject: true });
                continue;
            }
            // A table that can't be read would let its entries look unbilled; the Invoice command refuses
            // to invoice the project until it's fixed, and says so here. An archived project is never
            // invoiced, so there it guards nothing and isn't listed (OBS-359): its rows that read still bill,
            // and what changed in them is listed as for any invoice, as the error log lists it.
            if (invoice.problem && !this.isArchived(invoice.project)) {
                model.projectProblems.push({ project: invoice.project, only: "project", invoice, problem: invoice.problem });
                continue;
            }
            for (const change of byInvoice.get(invoice) ?? []) {
                if (change.kind !== "wording") model.projectProblems.push({ project: invoice.project, only: "project", invoice, change });
            }
        }
        for (const twice of ledger.twice) {
            const project = twice.invoices[1].project ?? twice.invoices[0].project;
            if (project) model.projectProblems.push({ project, only: "project", twice });
        }
        return model;
    }

    // A project and every project below it
    /**
     * @param {string} root
     * @param {Map<string, string | null>} parent
     * @returns {Set<string>}
     */
    subtree(root, parent) {
        const out = new Set([root]);
        for (const p of parent.keys()) {
            /** @type {Set<string>} */
            const seen = new Set();
            for (let up = p; up && !seen.has(up); up = parent.get(up)) {
                seen.add(up);
                if (up === root) { out.add(p); break; }
            }
        }
        return out;
    }

    // scope: { kind: "all" } | { kind: "month", month: "YYYY-MM" } | { kind: "project", path }
    //      | { kind: "period", unit: "week" | "month" | "year", key: "2026w38" | "2026-09" | "2026" }
    /**
     * @param {Model} model
     * @param {Scope} scope
     * @returns {Scoped}
     */
    inScope(model, scope) {
        if (scope.kind === "project") {
            const set = this.subtree(scope.path, model.parent);
            return {
                entries: model.entries.filter((e) => set.has(e.project)),
                problems: model.problems.filter((p) => p.projects.some((x) => set.has(x))),
                projectProblems: model.projectProblems.filter((p) => set.has(p.project) || (p.parent && p.parent === scope.path)),
            };
        }
        /** @type {(d: string) => boolean} */
        const want = scope.kind === "all" ? () => true
            : scope.kind === "period" ? (d) => this.periodOf(d, scope.unit) === scope.key
            : (d) => d.startsWith(scope.month + "-");
        const entries = model.entries.filter((e) => want(e.date));
        // A Problem on a line in a week's, month's or year's note (`unit`) is in reports of that period and longer
        /** @type {Record<string, number>} */
        const rank = { week: 0, month: 1, year: 2 };
        const span = scope.kind === "period" ? rank[scope.unit] : scope.kind === "month" ? rank.month : Infinity;
        const holds = (/** @type {Problem} */ p) => want(p.date) && (!p.unit || span >= rank[p.unit]);
        // A problem about a project is the period's when the period has time on that project or on a
        // project below it, whose hours add up into it and which can take its rate from it (OBS-29)
        /** @type {Set<string>} */
        const worked = new Set();
        for (const e of entries) {
            for (let up = e.project; up && !worked.has(up); up = model.parent.get(up)) worked.add(up);
        }
        /** @type {ProjectProblem[]} */
        const projectProblems = [];
        for (const p of model.projectProblems) {
            // An invoice's changes, and billing settings, are for the project's own note (OBS-5)
            if (p.only === "project") continue;
            if (p.conflict) {
                // Said once, in the line's own period: its time counts nowhere, so no entry finds it,
                // and it may have none
                if (p.conflict.side === "line" && want(p.conflict.date)) projectProblems.push(p);
            } else if (worked.has(p.project) || (p.parent && worked.has(p.parent))) {
                projectProblems.push(p);
            }
        }
        return { entries, problems: model.problems.filter(holds), projectProblems };
    }

    // ---------------------------------------------------------------- periods

    // The reader of periodic note names this report reads task lines with (OBS-297): a link's name, or its
    // path's last part, in; { unit, date } (the period's first day) or null out. The one a run took when it
    // began (refresh, currentModel), else Plainday's (PeriodicNotes.reader), else plainName where Plainday
    // isn't loaded. Every TaskIds helper the report calls is handed it.
    /** @returns {NameReader} */
    reader() {
        return this.runRead ?? plainday?.PeriodicNotes?.reader?.() ?? TimeReport.plainName;
    }

    // The link text for a day's note, the other way round (OBS-298): `link(date)`, YYYY-MM-DD in, gives the name
    // the daily notes' format gives that day (PeriodicNotes.where), or its path when another note has that name, as
    // Schedule and DueDate link a day. The one a run took when it began (refresh, currentModel), else a new one,
    // which counts the vault's note names once, the first time it's asked: a writer takes one for all its links.
    // Where Plainday isn't loaded (the Raycast timer, the demo's render, the tests), the date itself, the demo's name.
    /** @returns {DayLink} */
    dayLinks() {
        return this.runName ?? this.newDayLinks();
    }

    /** @returns {DayLink} */
    newDayLinks() {
        const notes = plainday?.PeriodicNotes;
        if (!notes?.where) return (date) => date;
        /** @type {Map<string, string>} */
        const seen = new Map();
        return (date) => {
            let out = seen.get(date);
            if (out === undefined) {
                const { path, name } = notes.where("day", date);
                out = this.noteLinktext(path, name);
                seen.set(date, out);
            }
            return out;
        };
    }

    // The link text for the note at `path`, named `name`, as Obsidian writes a new link to it, by its New link
    // format setting (OBS-343), as AddTaskNote.linktextFor gives it: a note that exists, by Obsidian's own link
    // text (with the default setting, its name, or its path when another note has the name); one not made yet,
    // by its name, or its path when a note of that name exists. Only where Plainday is loaded.
    /**
     * @param {string} path
     * @param {string} name
     * @returns {string}
     */
    noteLinktext(path, name) {
        const file = app.vault.getFileByPath(path);
        if (file) return app.metadataCache.fileToLinktext(file, "", true);
        return app.metadataCache.getFirstLinkpathDest(name, "") ? path.replace(/\.md$/, "") : name;
    }

    // The names read where Plainday isn't loaded (the Raycast timer, the demo's render, the private tests),
    // the demo's own, worked out without moment: a day YYYY-MM-DD, a week gggg[w]ww (English Sunday weeks),
    // a month YYYY-MM and a year YYYY. A name of another shape isn't a periodic note's.
    /**
     * @param {string} linktext
     * @returns {Period | null}
     */
    static plainName(linktext) {
        const name = String(linktext ?? "").split("/").pop().trim();
        let m = name.match(/^(\d{4})-(\d{2})-(\d{2})$/);
        if (m) {
            const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
            return +m[1] >= 1000 && d.toISOString().slice(0, 10) === name ? { unit: "day", date: name } : null;
        }
        if (/^\d{4}w\d{2}$/.test(name)) {
            const [start] = TimeReport.prototype.plainWeekRange(name);
            return TimeReport.prototype.plainWeekKey(start) === name ? { unit: "week", date: start } : null;
        }
        if (/^\d{4}-(?:0[1-9]|1[0-2])$/.test(name)) return { unit: "month", date: `${name}-01` };
        if (/^\d{4}$/.test(name)) return { unit: "year", date: `${name}-01-01` };
        return null;
    }

    // How weeks are counted and the weekly, monthly and yearly notes named (OBS-91): the week settings
    // (DatePrompt.weekRules), as Jump to date, Schedule and PeriodicNotes name them, read once per report
    // (build resets it). Weeks start on the settings' first day, or on Monday for an ISO week pattern
    // (GGGG-[W]WW). Where Plainday isn't loaded (the Raycast timer, the private tests), and in a vault whose
    // weeks are English Sunday weeks named gggg[w]ww, YYYY-MM and YYYY (`plain`), the names are worked out
    // here, without moment. { rules, names, weekStart, plain, memo }
    static NAMES = { week: "gggg[w]ww", month: "YYYY-MM", year: "YYYY" };
    /** @returns {Calendar} */
    calendar() {
        if (this.cal) return this.cal;
        /**
         * @template T
         * @param {() => T} fn
         * @param {T} fallback
         * @returns {T}
         */
        const read = (fn, fallback) => {
            try {
                return fn() ?? fallback;
            } catch {
                return fallback;
            }
        };
        const rules = read(() => plainday?.DatePrompt?.weekRules?.(), null);
        const names = rules?.format ?? TimeReport.NAMES;
        const iso = /[GW]/.test(String(names.week).replace(/\[[^\]]*\]/g, ""));
        const weekStart = iso ? 1 : rules?.weekStart ?? 0;
        // English weeks: week 1 is the week with January 1st
        const doy = rules ? read(() => /** @type {MomentFn} */ (moment).localeData(rules.locale).firstDayOfYear?.(), 6) : 6;
        const same = Object.keys(TimeReport.NAMES).every((u) => names[u] === TimeReport.NAMES[u]);
        const plain = !rules || typeof moment !== "function" || (same && weekStart === 0 && doy === 6);
        this.cal = { rules, names, weekStart, plain, memo: /** @type {Map<string, string | null>} */ (new Map()) };
        return this.cal;
    }

    // The first day of the week a date is in, by the week settings
    /**
     * @param {string} date
     * @returns {string}
     */
    weekFirst(date) {
        const n = Date.UTC(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8, 10)) / 864e5;
        const first = n - (new Date(n * 864e5).getUTCDay() - this.calendar().weekStart + 7) % 7;
        return new Date(first * 864e5).toISOString().slice(0, 10);
    }

    // The name of the week a date falls in, as its weekly note is named: 2026-09-13 → 2026w38, and
    // 2026-12-27 → 2027w01 in the demo (English weeks: week 1 is the week with January 1st)
    /**
     * @param {string} date
     * @returns {string}
     */
    weekKey(date) {
        return this.periodOf(date, "week");
    }

    // English Sunday weeks named gggg[w]ww, worked out without moment
    /**
     * @param {string} date
     * @returns {string}
     */
    plainWeekKey(date) {
        const [y, m, d] = date.split("-").map(Number);
        const day = Date.UTC(y, m - 1, d) / 864e5;
        const dow = (/** @type {number} */ n) => new Date(n * 864e5).getUTCDay();
        const start = day - dow(day);
        const weekYear = new Date((start + 6) * 864e5).getUTCFullYear();
        const jan1 = Date.UTC(weekYear, 0, 1) / 864e5;
        const week = Math.floor((start - (jan1 - dow(jan1))) / 7) + 1;
        return `${weekYear}w${String(week).padStart(2, "0")}`;
    }

    /**
     * @param {string} date
     * @returns {string}
     */
    dayName(date) {
        const [y, m, d] = date.split("-").map(Number);
        return ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
    }

    // The name of the week's, month's or year's note a date falls in
    /**
     * @param {string} date
     * @param {string} unit
     * @returns {string}
     */
    periodOf(date, unit) {
        const cal = this.calendar();
        if (cal.plain) return unit === "week" ? this.plainWeekKey(date) : unit === "month" ? date.slice(0, 7) : date.slice(0, 4);
        const k = `${unit}|${date}`;
        let name = cal.memo.get(k);
        if (name === undefined) {
            name = /** @type {MomentFn} */ (moment)(date, "YYYY-MM-DD", true).locale(cal.rules.locale).format(cal.names[unit]);
            cal.memo.set(k, name);
            // Its first day, for a pattern that doesn't read back as the period it was made from
            // (YYYY-[W]WW names 2027-01-01 2027-W53)
            const first = unit === "week" ? this.weekFirst(date) : unit === "month" ? `${date.slice(0, 7)}-01` : `${date.slice(0, 4)}-01-01`;
            if (!cal.memo.get(`start|${unit}|${name}`)) cal.memo.set(`start|${unit}|${name}`, first);
        }
        return name;
    }

    // The first day (YYYY-MM-DD) of the week, month or year a note's name stands for, or null when the
    // name isn't one
    /**
     * @param {string} unit
     * @param {string} name
     * @returns {string | null}
     */
    periodStartOf(unit, name) {
        const cal = this.calendar();
        if (cal.plain) {
            if (unit === "week") return /^\d{4}w\d{2}$/.test(name) ? this.plainWeekRange(name)[0] : null;
            if (unit === "month") return /^\d{4}-(?:0[1-9]|1[0-2])$/.test(name) ? `${name}-01` : null;
            return /^\d{4}$/.test(name) ? `${name}-01-01` : null;
        }
        const k = `start|${unit}|${name}`;
        if (cal.memo.has(k)) return cal.memo.get(k);
        /** @type {string | null} */
        let start = null;
        try {
            const m = /** @type {MomentFn} */ (moment)(name, cal.names[unit], cal.rules.locale, true);
            if (m.isValid() && m.format(cal.names[unit]) === name) {
                // A week's name reads as a day in that week: its first by the week settings
                start = unit === "week" ? this.weekFirst(m.format("YYYY-MM-DD")) : m.clone().startOf(unit).format("YYYY-MM-DD");
            }
        } catch {
            start = null;
        }
        cal.memo.set(k, start);
        return start;
    }

    // Periods' names, oldest first
    /**
     * @param {string} unit
     * @param {Iterable<string>} names
     * @returns {string[]}
     */
    byStart(unit, names) {
        return [...names].sort((a, b) => String(this.periodStartOf(unit, a)).localeCompare(String(this.periodStartOf(unit, b))));
    }

    // Every week, month and year that has at least one entry, or a flat fee earned in it:
    // { week: [...], month: [...], year: [...] }
    /**
     * @param {Model} model
     * @returns {Record<string, string[]>}
     */
    periodsWithEntries(model) {
        /** @type {Record<string, string[]>} */
        const out = {};
        // Time that isn't counted (Problems say why) has a period too, though nothing else may be in it
        const dates = [...model.entries.map((e) => e.date), ...(model.disputed ?? []).map((e) => e.date), ...this.earnedFees(model).map((f) => f.date)];
        for (const unit of ["week", "month", "year"]) {
            out[unit] = this.byStart(unit, new Set(dates.map((d) => this.periodOf(d, unit))));
        }
        return out;
    }

    // The flat fees with an `earned` day: [{ project, date, cents }], archived projects' included
    // (OBS-213). A day still to come counts now, in its period: a fee invoiced ahead (Brian, 2026-10-11).
    /**
     * @param {Model} model
     * @returns {{ project: string, date: string, cents: number }[]}
     */
    earnedFees(model) {
        return [...(model.money ?? /** @type {Map<string, Money>} */ (new Map()))].filter(([, m]) => m.fee && m.earned)
            .map(([project, m]) => ({ project, date: m.earned, cents: Math.round(m.fee * 100) }));
    }

    // First and last day (YYYY-MM-DD) of a week by its name, for its title
    /**
     * @param {string} key
     * @returns {[string, string]}
     */
    weekRange(key) {
        if (this.calendar().plain) return this.plainWeekRange(key);
        const start = this.periodStartOf("week", key);
        const n = Date.UTC(+start.slice(0, 4), +start.slice(5, 7) - 1, +start.slice(8, 10)) / 864e5;
        return [start, new Date((n + 6) * 864e5).toISOString().slice(0, 10)];
    }

    /**
     * @param {string} key
     * @returns {[string, string]}
     */
    plainWeekRange(key) {
        const weekYear = +key.slice(0, 4), week = +key.slice(5);
        const jan1 = Date.UTC(weekYear, 0, 1) / 864e5;
        const start = jan1 - new Date(jan1 * 864e5).getUTCDay() + (week - 1) * 7;
        const iso = (/** @type {number} */ n) => new Date(n * 864e5).toISOString().slice(0, 10);
        return [iso(start), iso(start + 6)];
    }

    // Where a project's timesheet note goes when it has none yet: beside the project's note
    /**
     * @param {string} project
     * @returns {string}
     */
    sheetPath(project) {
        const dir = this.dirname(project);
        return `${dir ? `${dir}/` : ""}${this.basename(project)}${TimeReport.SHEET}.md`;
    }

    // The whole of a new timesheet note: an id, the timesheet tag, its project as `parent` and the class for
    // its day bands (OBS-242), then its report, with no heading: the whole note is the report (OBS-167)
    /**
     * @param {string} id
     * @param {string} parent
     * @param {string} block
     * @returns {string}
     */
    sheetNote(id, parent, block) {
        return `---\nid: ${id}\ntags:\n  - timesheet\nparent: ${JSON.stringify(parent)}\ncssclasses:\n  - ${TimeReport.SHEET_CLASS}\n---\n\n${block}\n`;
    }

    // The edit { start, end, text } that gives a timesheet made before OBS-242 its class, keeping any
    // class it has: `cssclasses` as a list (indented or not), `[a, b]` or one class. Null when it has
    // it, has no properties, or has `cssclasses` in a form this doesn't read (a comment after it, a list
    // over several lines): a note left as it is beats properties that no longer parse, which would lose
    // its `timesheet` tag.
    /**
     * @param {string} content
     * @returns {{ start: number, end: number, text: string } | null}
     */
    sheetClass(content) {
        const cls = TimeReport.SHEET_CLASS;
        const nl = content.includes("\r\n") ? "\r\n" : "\n";
        const lines = content.split("\n").map((l) => l.replace(/\r$/, ""));
        if (lines[0] !== "---") return null;
        const close = lines.findIndex((l, i) => i > 0 && /^(?:---|\.\.\.)\s*$/.test(l));
        if (close === -1) return null;
        const offset = (/** @type {number} */ n) => content.split("\n").slice(0, n).reduce((sum, l) => sum + l.length + 1, 0);
        const unquote = (/** @type {string} */ v) => v.trim().replace(/^(["'])(.*)\1$/, "$2").trim();
        const KEY = /^(["']?)cssclasses\1\s*:(.*)$/;
        const key = lines.findIndex((l, i) => i > 0 && i < close && KEY.test(l));
        if (key === -1) return { start: offset(close), end: offset(close), text: `cssclasses:${nl}  - ${cls}${nl}` };
        const value = lines[key].match(KEY)[2].trim();
        const whole = { start: offset(key), end: offset(key) + lines[key].length };
        if (value.includes("#")) return null;
        if (!value) {
            // Its items, with blank and comment lines between them; the new one goes after the last
            let last = key;
            for (let j = key + 1; j < close; j++) {
                if (/^\s*-(?:\s|$)/.test(lines[j])) last = j;
                else if (lines[j].trim() && !lines[j].trim().startsWith("#")) break;
            }
            const items = lines.slice(key + 1, last + 1).filter((l) => /^\s*-(?:\s|$)/.test(l));
            if (items.some((l) => unquote(l.replace(/^\s*-/, "")) === cls)) return null;
            const indent = items.length ? items[0].match(/^\s*/)[0] : "  ";
            return { start: offset(last + 1), end: offset(last + 1), text: `${indent}- ${cls}${nl}` };
        }
        if (value.startsWith("[")) {
            if (!value.endsWith("]")) return null;
            const items = value.slice(1, -1).split(",").map((v) => v.trim()).filter(Boolean);
            return items.some((v) => unquote(v) === cls) ? null : { ...whole, text: `cssclasses: [${[...items, cls].join(", ")}]` };
        }
        if (/^(?:null|~)$/i.test(value)) return { ...whole, text: `cssclasses:${nl}  - ${cls}` };
        if (/^[{|>&*!]/.test(value)) return null;
        return unquote(value) === cls ? null : { ...whole, text: `cssclasses:${nl}  - ${value}${nl}  - ${cls}` };
    }

    // Whether a note gets a timesheet: a project does, an area doesn't, since its time never ends and
    // its timesheet would only grow (OBS-131). An area's own report still shows its hours. An area
    // billed by the hour keeps one: Invoice bills it, and its timesheet is where billed and held-back
    // entries show.
    /**
     * @param {string} path
     * @param {ReportIndex} index
     * @param {Model} [model]
     * @returns {boolean}
     */
    takesTimesheet(path, index, model) {
        return !this.isAreaOnly(path, index) || model?.money?.get(path)?.type === "hourly";
    }

    // Whether a project's timesheet has entries to show
    /**
     * @param {Model} model
     * @param {string} project
     * @returns {boolean}
     */
    sheetHasEntries(model, project) {
        const b = model.billing;
        const on = b ? /** @type {Set<string | null>} */ (b.billing.scope(project, model, this, b.index)) : new Set([project]);
        return model.entries.some((e) => on.has(e.project));
    }

    // ---------------------------------------------------------------- rendering

    // Each entry up to the next ROUND_TO minutes, as invoices are billed (decided 2026-09-14)
    /**
     * @param {number} minutes
     * @returns {number}
     */
    rounded(minutes) {
        const step = TimeReport.ROUND_TO;
        if (!(step > 0) || minutes <= 0) return minutes;
        return Math.ceil(minutes / step) * step;
    }

    /**
     * @param {number} minutes
     * @returns {string}
     */
    hours(minutes) {
        return (minutes / 60).toFixed(2);
    }

    // A table cell: hours with two decimals so columns line up, blank for zero so the cells where
    // work happened stand out (Brian, 2026-09-17)
    /**
     * @param {number} minutes
     * @returns {string}
     */
    hoursCell(minutes) {
        const h = this.hours(minutes);
        return h === "0.00" ? "" : h;
    }

    // A money cell, blank for nothing earned
    /**
     * @param {number} cents
     * @returns {string}
     */
    moneyCell(cents) {
        return cents ? this.money(cents) : "";
    }

    // A date as Plainday writes one (Dates, OBS-309), with its year: "9/17/26", "17.9.26". Where Plainday
    // isn't loaded (the Raycast timer, which writes no dates), "M/D/YY".
    /**
     * @param {string} date
     * @returns {string}
     */
    shortDate(date) {
        const [y, m, d] = date.split("-");
        return plainday?.Dates?.year(date) ?? `${+m}/${+d}/${y.slice(2)}`;
    }

    // The same without the year: "9/17", "17.9."
    /**
     * @param {string} date
     * @returns {string}
     */
    md(date) {
        return plainday?.Dates?.day(date) ?? `${+date.slice(5, 7)}/${+date.slice(8, 10)}`;
    }

    // Two days as a range, as a week's row and column are headed: "9/13-9/19", "13.9.-19.9."
    /**
     * @param {string} from
     * @param {string} to
     * @returns {string}
     */
    mdRange(from, to) {
        return plainday?.Dates?.range(from, to) ?? `${this.md(from)}-${this.md(to)}`;
    }

    // Text quoted from notes can't open a comment in the report and hide its end marker, or run as Templater.
    // Running it twice changes nothing more (OBS-184: a table's cells are defused before they're measured,
    // and the report's lines again after): `%%%` becomes `%`, a zero-width space, `%`, another, `%`, with no `%%` left.
    /**
     * @param {unknown} text
     * @returns {string}
     */
    defuse(text) {
        return String(text ?? "").replace(/%(?=%)/g, "%\u200B").replace(/<!--/g, "<\u200B!--").replace(/-->/g, "--\u200B>")
            .replace(/<%/g, "<\u200B%");   // Templater syntax, which a device could run when the note syncs in
    }

    // Totals in minutes, plus Earned in cents for entries whose project has an hourly rate, and
    // Invested in cents for entries whose non-billable project has a rate (OBS-156), which never adds to
    // Earned. Billable or not was decided in `build`; `money` is only needed for Earned and Invested.
    /**
     * @param {Entry[]} entries
     * @param {Map<string, Money>} [money]
     * @returns {Totals}
     */
    totals(entries, money = new Map()) {
        const t = { count: 0, exact: 0, billable: 0, free: 0, cents: 0, rated: false, invested: 0, valued: false };
        // "date cents" (a day and an hourly rate in cents) → billable minutes, and → a valued note's minutes
        const minutesByRate = /** @type {Map<string, number>} */ (new Map()), minutesByValue = /** @type {Map<string, number>} */ (new Map());
        /** @type {(map: Map<string, number>, e: Entry, rate: number, minutes: number) => void} */
        const add = (map, e, rate, minutes) => {
            const key = `${e.date} ${Math.round(rate * 100)}`;
            map.set(key, (map.get(key) ?? 0) + minutes);
        };
        for (const e of entries) {
            t.count++;
            t.exact += e.minutes;
            const minutes = this.rounded(e.minutes);
            t[e.billable ? "billable" : "free"] += minutes;
            const m = money.get(e.project);
            if (m?.rate && e.billable) {
                t.rated = true;
                add(minutesByRate, e, m.rate, minutes);
            } else if (m?.invest) {
                t.valued = true;
                add(minutesByValue, e, m.invest, minutes);
            }
        }
        // Hours × rate per day and rate, as an invoice bills them (a row per date and rate, OBS-5): at a
        // whole-dollar rate every quarter hour is whole cents, and Earned, a timesheet and its invoices
        // agree. Invested is priced the same way, so it's what billing that time would have brought in.
        const price = (/** @type {Map<string, number>} */ map) => [...map].reduce((sum, [key, minutes]) => sum + Math.round(minutes * Number(key.split(" ")[1]) / 60), 0);
        t.cents = price(minutesByRate);
        t.invested = price(minutesByValue);
        return t;
    }

    /**
     * @param {number} cents
     * @returns {string}
     */
    money(cents) {
        const [whole, frac] = (cents / 100).toFixed(2).split(".");
        return `$${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",")}.${frac}`;
    }

    /**
     * @param {string} month
     * @returns {string}
     */
    monthTitle(month) {
        return `${TimeReport.MONTHS[+month.slice(5) - 1]} ${month.slice(0, 4)}`;
    }

    // The projects `entries` were logged to directly, by name. In tables that list projects, each row
    // counts only its own entries, so the rows add up to All; a parent project with nothing logged to
    // it directly has no row, and its sub-projects show on their own (decided 2026-09-14).
    /**
     * @param {Entry[]} entries
     * @returns {string[]}
     */
    ownProjects(entries) {
        return [...new Set(entries.map((e) => e.project).filter(Boolean))]
            .sort((x, y) => this.basename(x).localeCompare(this.basename(y)));
    }

    // A table's rows for `projects` (OBS-167): the projects' rows, then, when there are areas, an
    // **Area** row with `width - 1` blank cells, heading the areas below it as Project heads the
    // table, and the areas' rows, each group in the order given. `row(path)` makes one row's cells. The
    // **Area** row has no numbers, so the rows still add up to All.
    /**
     * @param {Model} model
     * @param {string[]} projects
     * @param {(p: string) => string[]} row
     * @param {number} width
     * @returns {string[][]}
     */
    groupedRows(model, projects, row, width) {
        const isArea = (/** @type {string} */ p) => model.areas?.has(p) ?? false;
        const areas = projects.filter(isArea);
        return [...projects.filter((p) => !isArea(p)).map(row),
            ...(areas.length ? [this.boldRow(["Area", .../** @type {(n: number) => string[]} */ (Array)(width - 1).fill("")]), ...areas.map(row)] : [])];
    }

    // Earned for a row, or "" when the row's own project isn't hourly or nothing had a rate
    /**
     * @param {Totals} t
     * @param {string | null} project
     * @param {Model} model
     * @returns {number | null}
     */
    earnedFor(t, project, model) {
        const m = project ? model.money.get(project) ?? /** @type {Partial<Money>} */ ({}) : /** @type {Partial<Money>} */ ({});
        return t.rated && !(m.type && m.type !== "hourly") ? t.cents : null;
    }

    // A weekly or monthly note's Earnings (OBS-133): a row per project that bills and has billable time
    // in the period (its own entries), with Billable, Rate and Earned, then All. A flat fee's row is there
    // when it has time in the period or was earned in it: no hours (they aren't billed by the hour), and
    // its fee as Earned in the period it was earned (`earned`), else N/A. Non-billable projects and
    // Unassigned are only in Hours. [] when nothing bills.
    /**
     * @param {Model} model
     * @param {Entry[]} entries
     * @param {NoteLink} link
     * @param {PeriodScope} scope
     * @returns {string[]}
     */
    earnedTable(model, entries, link, scope) {
        const earned = this.earnedFees(model).filter((f) => this.periodOf(f.date, scope.unit) === scope.key);
        const flatHere = /** @type {Map<string, number>} */ (new Map(earned.map((f) => [f.project, f.cents])));
        const projects = [...new Set([...this.ownProjects(entries), ...flatHere.keys()])]
            .sort((x, y) => this.basename(x).localeCompare(this.basename(y)));
        const rows = /** @type {Map<string, string[]>} */ (new Map()), hourly = /** @type {Entry[]} */ ([]);
        for (const p of projects) {
            const m = model.money.get(p) ?? /** @type {Partial<Money>} */ ({});
            if (m.type === "non-billable") continue;
            if (m.type === "flat") { rows.set(p, [this.cell(link(p)), "–", m.label, flatHere.has(p) ? this.money(flatHere.get(p)) : "N/A"]); continue; }
            const list = entries.filter((e) => e.project === p);
            const t = this.totals(list, model.money);
            if (!t.billable) continue;
            const cents = this.earnedFor(t, p, model);
            hourly.push(...list);
            rows.set(p, [this.cell(link(p)), this.hoursCell(t.billable), m.label ?? "", cents === null ? "" : this.moneyCell(cents)]);
        }
        if (!rows.size) return [];
        // All is priced the way the rows' entries would be invoiced together, as Total is in a project's
        // tables, plus the flat fees earned here; with only flat fees not earned here it would be blank
        const t = this.totals(hourly, model.money);
        const fees = earned.reduce((sum, f) => sum + f.cents, 0);
        return this.table(["Project", "Billable", "Rate", "Earned"], this.numberAlign(4), [...this.groupedRows(model, [...rows.keys()], (p) => rows.get(p), 4),
            ...(hourly.length || fees ? [this.boldRow(["All", this.hoursCell(t.billable), "", this.moneyCell(t.cents + fees)])] : [])]);
    }

    // A project or area note (OBS-133), its sub-projects' time included. By Project, only when time was
    // logged to a sub-project: the note's own row first (blank when it has none), a row per sub-project,
    // then Total. Then By Week or By Month (see reportUnit), newest first, then Total, which matches By
    // Project's. Each table under its own H3; columns as `moneyColumns` says.
    /**
     * @param {Model} model
     * @param {Entry[]} entries
     * @param {ProjectScope} scope
     * @param {NoteLink} link
     * @returns {string[]}
     */
    projectTables(model, entries, scope, link) {
        if (!entries.length) return ["No time entries."];
        const subs = this.ownProjects(entries).filter((p) => p !== scope.path);
        const has = this.moneyColumns(model, [scope.path, ...subs]);
        /** @type {string[]} */
        const out = [];
        if (subs.length) {
            const head = ["Project", ...this.numberHeads(has, { rate: true })];
            const rows = [scope.path, ...subs].map((p) => [this.cell(link(p)), ...this.numberCells(model, entries.filter((e) => e.project === p), has, { project: p, rate: true })]);
            out.push("### By Project", "", ...this.table(head, this.numberAlign(head.length),
                [...rows, this.boldRow(["Total", ...this.numberCells(model, entries, has, { rate: true })])]), "");
        }
        const unit = this.reportUnit(model, scope.path, entries);
        const head = [unit === "week" ? "Week" : "Month", ...this.numberHeads(has)];
        const rows = this.periodRows(entries, unit, scope.linkTarget).map(({ label, list }) => [label, ...this.numberCells(model, list, has)]);
        out.push(`### By ${unit === "week" ? "Week" : "Month"}`, "", ...this.table(head, this.numberAlign(head.length),
            [...rows, this.boldRow(["Total", ...this.numberCells(model, entries, has)])]));
        return out;
    }

    // Which number columns a project or area note's tables have, from how the projects in them bill
    // (OBS-133): Exact and Total always; 🆓, Billable, Rate and Earned when any of them bills by the hour
    // (or by default, with no `rate_type`); Rate and Invested when a non-billable one has a rate that
    // values its time (OBS-156). A flat fee's hours aren't billed one by one, so it has Exact and Total
    // only, and its fee is in the summary. { billed, valued }
    /**
     * @param {Model} model
     * @param {string[]} projects
     * @returns {{ billed: boolean, valued: boolean }}
     */
    moneyColumns(model, projects) {
        const m = (/** @type {string} */ p) => model.money.get(p) ?? /** @type {Partial<Money>} */ ({});
        return { billed: projects.some((p) => m(p).type !== "non-billable" && m(p).type !== "flat"), valued: projects.some((p) => m(p).invest) };
    }

    // Their headings, in order: Exact, Total, 🆓, Billable, Rate (By Project only), Earned, Invested
    /**
     * @param {{ billed: boolean, valued: boolean }} has
     * @param {{ rate?: boolean }} [options]
     * @returns {string[]}
     */
    numberHeads({ billed, valued }, { rate = false } = {}) {
        return ["Exact", "Total", ...(billed ? ["🆓", "Billable"] : []), ...(rate && (billed || valued) ? ["Rate"] : []),
            ...(billed ? ["Earned"] : []), ...(valued ? ["Invested"] : [])];
    }

    // Their cells for `list`, the row of `project` (its Rate and, when it's hourly, its Earned) or a
    // row of several projects (a period, a Total: Earned is whatever its hourly entries earned). A
    // non-billable row leaves its money cells blank.
    /**
     * @param {Model} model
     * @param {Entry[]} list
     * @param {{ billed: boolean, valued: boolean }} has
     * @param {{ project?: string | null, rate?: boolean }} [options]
     * @returns {string[]}
     */
    numberCells(model, list, { billed, valued }, { project = null, rate = false } = {}) {
        const t = this.totals(list, model.money);
        const earned = this.earnedFor(t, project, model);
        return [this.hoursCell(t.exact), this.hoursCell(t.billable + t.free),
            ...(billed ? [this.hoursCell(t.free), this.hoursCell(t.billable)] : []),
            ...(rate && (billed || valued) ? [project ? model.money.get(project)?.label ?? "" : ""] : []),
            ...(billed ? [earned === null ? "" : this.moneyCell(earned)] : []),
            ...(valued ? [t.valued ? this.moneyCell(t.invested) : ""] : [])];
    }

    // A table's lines, padded the way Obsidian's table editor pads one (OBS-184), so that clicking into
    // it changes nothing: the time report compares its block exactly, and a table Obsidian had padded
    // would be written back every run. Every table the system writes comes from here; tables.test.mjs
    // fails on a row built by hand.
    //   - `head` is the header's cells, `align` each column's "left", "right", "center" or null (plain),
    //     and `rows` each row's cells: Markdown already fit for a cell (see tableText and cell). Each cell is
    //     defused here, before it's measured, since the report defuses its lines afterwards (see render).
    //   - A column is as wide as its longest cell as written, plus 2, and at least 5. "As written": a
    //     `\|` is two characters, a link its whole source, and a character counts as JavaScript counts
    //     it, so ✅ is 1 and ⚠️ is 2, and such columns don't line up by eye. Obsidian counts the same way.
    //   - A cell has one space before its text and the rest after it; right-aligned, the rest before it
    //     and one after; centered, split, with the extra one after. The second row fills each column
    //     with dashes, with the alignment's colons.
    //   - `comments` is the hidden comments for the header (headerComments), which go at the start of its
    //     first cell and are measured with it (OBS-238). They go in as they are, after the cells are defused.
    /**
     * @param {string[]} head
     * @param {(string | null)[]} align
     * @param {unknown[][]} rows
     * @param {{ comments?: string }} [options]
     * @returns {string[]}
     */
    table(head, align, rows, { comments = "" } = {}) {
        const lines = [head, ...rows].map((row) => {
            if (row.length > align.length) throw new Error(`TimeReport.table: a row of ${row.length} cells in a table of ${align.length} columns`);
            return align.map((_, i) => this.defuse(String(row[i] ?? "")).trim());
        });
        if (comments) lines[0][0] = `${comments} ${lines[0][0]}`.trim();
        const width = align.map((_, i) => Math.max(5, ...lines.map((row) => row[i].length + 2)));
        /** @type {(text: string, i: number) => string} */
        const cell = (text, i) => {
            const space = width[i] - text.length;
            const before = align[i] === "right" ? space - 1 : align[i] === "center" ? Math.floor(space / 2) : 1;
            return " ".repeat(before) + text + " ".repeat(space - before);
        };
        /** @type {(a: string | null, w: number) => string} */
        const dashes = (a, w) => (a === "left" ? ` :${"-".repeat(w - 3)} ` : a === "center" ? ` :${"-".repeat(w - 4)}: `
            : a === "right" ? ` ${"-".repeat(w - 3)}: ` : ` ${"-".repeat(w - 2)} `);
        const line = (/** @type {string[]} */ cells) => `|${cells.join("|")}|`;
        return [line(lines[0].map(cell)), line(align.map((a, i) => dashes(a, width[i]))), ...lines.slice(1).map((row) => line(row.map(cell)))];
    }

    // The alignments of a table whose first column names something and whose others hold numbers
    /**
     * @param {number} columns
     * @returns {(string | null)[]}
     */
    numberAlign(columns) {
        return [null, .../** @type {(n: number) => string[]} */ (Array)(columns - 1).fill("right")];
    }

    // A row with every cell that has something in it bolded (a Total)
    /**
     * @param {string[]} cells
     * @returns {string[]}
     */
    boldRow(cells) {
        return cells.map((v) => (v === "" ? "" : `**${v}**`));
    }

    // How a project or area note's time is broken down (OBS-133): an area's by month, since its time
    // never ends; a project's by week while its entries span WEEKS_MAX weeks or fewer, then by month,
    // so a year-long project doesn't reach 52 rows
    /**
     * @param {Model} model
     * @param {string} path
     * @param {Entry[]} entries
     * @returns {"week" | "month"}
     */
    reportUnit(model, path, entries) {
        if (model.areas?.has(path)) return "month";
        const dates = entries.map((e) => e.date).sort();
        const first = (/** @type {string} */ date) => {
            const d = this.weekFirst(date);
            return Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / 864e5;
        };
        return (first(dates.at(-1)) - first(dates[0])) / 7 + 1 <= TimeReport.WEEKS_MAX ? "week" : "month";
    }

    // The rows of a By Week or By Month table, newest first: [{ label, list }]. A week links its weekly
    // note (`9/13-9/19`). By month, each month of the latest entry's year links its monthly note
    // (`September 2026`), and each earlier year is one row linking its yearly note.
    /**
     * @param {Entry[]} entries
     * @param {string} unit
     * @param {LinkTarget} [linkTarget]
     * @returns {{ label: string, list: Entry[] }[]}
     */
    periodRows(entries, unit, linkTarget) {
        /** @type {LinkTarget} */
        const target = (u, key) => (linkTarget ? linkTarget(u, key) : key);
        /** @type {(u: string, key: string, label: string) => string} */
        const linked = (u, key, label) => {
            const t = target(u, key);
            return t === label ? `[[${t}]]` : `[[${t}\\|${label}]]`;
        };
        // Each row's period: { unit, key (its note's name), start (its first day) }
        const year = entries.reduce((y, e) => (e.date.slice(0, 4) > y ? e.date.slice(0, 4) : y), "");
        const periodOf = (/** @type {string} */ d) => {
            const u = unit === "week" ? "week" : d.slice(0, 4) === year ? "month" : "year";
            const start = u === "week" ? this.weekFirst(d) : u === "month" ? `${d.slice(0, 7)}-01` : `${d.slice(0, 4)}-01-01`;
            return { unit: u, key: this.periodOf(d, u), start };
        };
        /** @type {Map<string, { unit: string, key: string, start: string, list: Entry[] }>} */
        const rows = new Map();
        for (const e of entries) {
            const p = periodOf(e.date);
            if (!rows.has(p.start)) rows.set(p.start, { ...p, list: [] });
            rows.get(p.start).list.push(e);
        }
        return [...rows.values()].sort((a, b) => b.start.localeCompare(a.start)).map(({ unit: u, key, start, list }) => {
            if (u === "week") {
                const [from, to] = this.weekRange(key);
                return { label: linked("week", key, this.mdRange(from, to)), list };
            }
            return { label: u === "year" ? linked("year", key, key) : linked("month", key, this.monthTitle(start.slice(0, 7))), list };
        });
    }

    // The summary under Timesheet and Updated on a project or area note (OBS-133), its sub-projects
    // included: a label and a value a line.
    //   Hours:      20.50 used | 39.50 left        (`| 0.50 over` past the cap; no `left` without one)
    //   Earned:     $1,947.50 | $1,258.75 unpaid   (when it bills by the hour; see unpaidCents)
    //   Flat fee:   $1,200 | earned 9/30/26         (a flat fee: its own and its sub-projects' own)
    //   Eff. rate:  $87.53/hr                      (the effective hourly rate)
    // The effective rate of a note billed by the hour is Earned over its hours and its non-billable
    // sub-projects', 🆓 included, so it's at most the rates it bills at; a flat fee's is the fees, and
    // any Earned below it, over every hour. The earned day shows once every fee in it is earned. Two tabs line the values up in Live Preview's default font (Inter: a
    // tab is 17.8 px, the labels 52 to 66); Reading view shows a tab as a space.
    // Used is an hourly note's billable hours, as Invoice's cap warning counts them, and every hour of a
    // flat fee or a non-billable note. A non-billable note has a summary only when it has a cap.
    /**
     * @param {Model} model
     * @param {Entry[]} entries
     * @param {string} path
     * @returns {string[]}
     */
    summaryLines(model, entries, path) {
        const m = model.money.get(path);
        if (!m) return [];
        const billed = m.type !== "non-billable";
        if (!billed && !m.capMinutes) return [];
        const t = this.totals(entries, model.money);
        const all = t.billable + t.free;
        const used = billed && m.type !== "flat" ? t.billable : all;
        const left = m.capMinutes ? m.capMinutes - used : null;
        const lines = [["Hours:", `${this.hours(used)} used${left === null ? "" : ` | ${this.hours(Math.abs(left))} ${left < 0 ? "over" : "left"}`}`]];
        if (billed) {
            if (t.cents) {
                const unpaid = this.unpaidCents(model, entries);
                lines.push(["Earned:", `${this.money(t.cents)}${unpaid > 0 ? ` | ${this.money(unpaid)} unpaid` : ""}`]);
            }
            let money = t.cents, minutes = all;
            if (m.type === "flat") {
                // A sub-project that sets a flat fee of its own is paid on top of this one's, so both count
                const holders = [...this.subtree(path, model.parent)].map((p) => model.money.get(p)).filter((x) => x?.fee);
                const fees = holders.reduce((sum, x) => sum + Math.round(x.fee * 100), 0);
                const days = holders.map((x) => x.earned);
                const earned = days.length && days.every(Boolean) ? days.sort().at(-1) : null;
                if (fees) lines.push(["Flat fee:", `${this.money(fees).replace(/\.00$/, "")}${earned ? ` | earned ${this.shortDate(earned)}` : ""}`]);
                money += fees;
            } else {
                // A flat sub-project's time is paid by its own fee, not this note's rate
                const flat = this.totals(entries.filter((e) => model.money.get(e.project)?.type === "flat"), model.money);
                minutes -= flat.billable + flat.free;
            }
            if (minutes > 0 && money) lines.push(["Eff. rate:", `${this.money(Math.round((money * 60) / minutes))}/hr`]);
        }
        return lines.map(([label, value]) => `**${label}**\t\t${value}`);
    }

    // What's unpaid of `entries`' Earned, in cents, entry by entry as the timesheet stands them: every
    // billable hourly entry but one billed on a paid invoice. One that changed since a paid invoice
    // billed it is unpaid for the time it gained. So a paid invoice counts for what it billed whatever
    // the rate or the entry is now, and an entry on two counts once.
    /**
     * @param {Model} model
     * @param {Entry[]} entries
     * @returns {number}
     */
    unpaidCents(model, entries) {
        const standing = this.sheetStanding(model);
        /** @type {Entry[]} */
        const open = [];
        for (const e of entries) {
            if (!e.billable || this.hourlyCents(model, e) === null) continue;
            const s = standing(e);
            const paid = s.invoice?.status === "paid";
            if (s.kind === "billed" && paid) continue;
            if (s.kind === "changed" && paid) {
                const gained = this.rounded(e.minutes) - s.row.billed;
                if (gained > 0) open.push({ ...e, minutes: gained });
                continue;
            }
            open.push(e);
        }
        return this.totals(open, model.money).cents;
    }

    // A yearly note: a row per project (its own entries only), then Unassigned and All; a
    // column per month, headed with a link to that monthly note, then the year. `measure` is
    // "earned" (dollars) or "hours" (billable + 🆓). Earned has only the projects whose billable hours
    // earned something by the hour (a row with no rate would be blank), and the flat fees earned that
    // year, each in the month it was earned; no Unassigned, and [] without them.
    /**
     * @param {Model} model
     * @param {Entry[]} entries
     * @param {PeriodScope} scope
     * @param {NoteLink} link
     * @param {"earned" | "hours"} measure
     * @returns {string[]}
     */
    yearTable(model, entries, scope, link, measure) {
        // The year by its first day, and each month by its date (YYYY-MM) and its note's name, as the week
        // settings name them (OBS-91)
        const year = (this.periodStartOf("year", scope.key) ?? `${scope.key}`).slice(0, 4);
        const fees = measure === "earned" ? this.earnedFees(model).filter((f) => f.date.slice(0, 4) === year) : [];
        const earning = (/** @type {string} */ p) => this.earnedFor(this.totals(entries.filter((e) => e.project === p), model.money), p, model) > 0;
        const projects = measure === "hours" ? this.ownProjects(entries)
            : [...new Set([...this.ownProjects(entries).filter(earning), ...fees.map((f) => f.project)])].sort((x, y) => this.basename(x).localeCompare(this.basename(y)));
        if (measure === "earned" && !projects.length) return [];
        if (measure === "hours" && !entries.length) return ["No time entries."];
        const months = TimeReport.SHORT_MONTHS.map((name, i) => {
            const key = `${year}-${String(i + 1).padStart(2, "0")}`;
            return { name, key, note: this.periodOf(`${key}-01`, "month") };
        });
        const head = ["Project", ...months.map(({ name, note }) => `[[${scope.linkTarget ? scope.linkTarget("month", note) : note}\\|${name}]]`), scope.key];
        /** @type {string[][]} */
        const out = [];
        // A month's (or with `month` null, the year's) Earned: what the entries earned by the hour, and
        // the flat fees earned then (the project's, or every one on the All row)
        const value = (/** @type {Entry[]} */ list, /** @type {string | null} */ project, /** @type {string | null} */ month = null) => {
            const flat = measure === "earned" ? fees.filter((f) => (project ? f.project === project : true) && (!month || f.date.startsWith(month + "-"))).reduce((s, f) => s + f.cents, 0) : 0;
            if (!list.length && !flat) return "";
            const t = this.totals(list, model.money);
            if (measure === "hours") return this.hoursCell(t.billable + t.free);
            const c = (list.length ? this.earnedFor(t, project, model) ?? 0 : 0) + flat;
            return c ? this.money(c).replace(/\.00$/, "") : "";
        };
        const row = (/** @type {string} */ name, /** @type {Entry[]} */ list, /** @type {string | null} */ project, bold = false) => {
            const cells = [name, ...months.map(({ key }) => value(list.filter((e) => e.date.startsWith(key + "-")), project, key)), value(list, project)];
            return bold ? this.boldRow(cells) : cells;
        };
        out.push(...this.groupedRows(model, projects, (p) => row(this.cell(link(p)), entries.filter((e) => e.project === p), p), months.length + 2));
        const unassigned = entries.filter((e) => !e.project);
        if (unassigned.length && measure === "hours") out.push(row("Unassigned", unassigned, null));
        out.push(row("All", entries, null, true));
        return this.table(head, this.numberAlign(head.length), out);
    }

    // Hours by column: a row per project (its own entries), Unassigned and All; `columns` are
    // [{ head, match(entry) }], followed by a total column headed `totalHead`. Cells are hours
    // (billable + 🆓, rounded per entry), blank when none.
    /**
     * @param {Model} model
     * @param {Entry[]} entries
     * @param {GridColumn[]} columns
     * @param {string} totalHead
     * @param {NoteLink} link
     * @returns {string[]}
     */
    hoursGrid(model, entries, columns, totalHead, link) {
        const head = ["Project", ...columns.map((c) => c.head), totalHead];
        const hours = (/** @type {Entry[]} */ list) => {
            if (!list.length) return "";
            const t = this.totals(list, model.money);
            return this.hoursCell(t.billable + t.free);
        };
        const row = (/** @type {string} */ name, /** @type {Entry[]} */ list, bold = false) => {
            const cells = [name, ...columns.map((c) => hours(list.filter(c.match))), hours(list)];
            return bold ? this.boldRow(cells) : cells;
        };
        const out = this.groupedRows(model, this.ownProjects(entries), (p) => row(this.cell(link(p)), entries.filter((e) => e.project === p)), columns.length + 2);
        const unassigned = entries.filter((e) => !e.project);
        if (unassigned.length) out.push(row("Unassigned", unassigned));
        out.push(row("All", entries, true));
        return this.table(head, this.numberAlign(head.length), out);
    }

    // A weekly note's breakdown by day: a column per day of the week, from its first day, headed "Sun 9/6"
    // with a link to that daily note, by its name (dayLinks), then the week
    /**
     * @param {Model} model
     * @param {Entry[]} entries
     * @param {PeriodScope} scope
     * @param {NoteLink} link
     * @returns {string[]}
     */
    weekDaysTable(model, entries, scope, link) {
        const [from] = this.weekRange(scope.key);
        const start = Date.UTC(+from.slice(0, 4), +from.slice(5, 7) - 1, +from.slice(8, 10)) / 864e5;
        const days = Array.from({ length: 7 }, (_, i) => new Date((start + i) * 864e5).toISOString().slice(0, 10));
        const day = this.dayLinks();
        const columns = days.map((d) => ({ head: `[[${day(d)}\\|${this.dayName(d).slice(0, 3)} ${this.md(d)}]]`, match: (/** @type {Entry} */ e) => e.date === d }));
        return this.hoursGrid(model, entries, columns, "Week", link);
    }

    // A monthly note's breakdown by week: a column per week that overlaps the month, by the week
    // settings, headed "8/30-9/5" with a link to that weekly note, then the month. A week that straddles
    // two months counts only this month's days here, so the Month column matches the summary.
    /**
     * @param {Model} model
     * @param {Entry[]} entries
     * @param {PeriodScope} scope
     * @param {NoteLink} link
     * @returns {string[]}
     */
    monthWeeksTable(model, entries, scope, link) {
        const [y, m] = this.periodStartOf("month", scope.key).split("-").map(Number);
        const first = Date.UTC(y, m - 1, 1) / 864e5, last = Date.UTC(y, m, 0) / 864e5;
        /** @type {string[]} */
        const weeks = [];
        for (let n = first; n <= last; n++) {
            const key = this.weekKey(new Date(n * 864e5).toISOString().slice(0, 10));
            if (!weeks.includes(key)) weeks.push(key);
        }
        const columns = weeks.map((key) => {
            const [from, to] = this.weekRange(key);
            const target = scope.linkTarget ? scope.linkTarget("week", key) : key;
            return { head: `[[${target}\\|${this.mdRange(from, to)}]]`, match: (/** @type {Entry} */ e) => this.weekKey(e.date) === key };
        });
        return this.hoursGrid(model, entries, columns, "Month", link);
    }

    // `here`: the project or area note the report is written in ({ path, area }), so a Problem on one of its own
    // lines says "This project note" rather than naming the note twice (Brian, OBS-233's test round)
    /**
     * @param {Model} model
     * @param {Problem[]} problems
     * @param {ProjectProblem[]} projectProblems
     * @param {Entry[]} entries
     * @param {NoteLink} link
     * @param {ProjectScope | null} [here]
     * @returns {string[]}
     */
    problemLines(model, problems, projectProblems, entries, link, here = null) {
        /** @type {string[]} */
        const out = [];
        // A daily note's link, by its name (OBS-298)
        const day = this.dayLinks();
        const quote = (/** @type {string} */ text) => {
            const chars = Array.from(text);
            const t = chars.length > TimeReport.QUOTE_MAX ? chars.slice(0, TimeReport.QUOTE_MAX - 1).join("").trimEnd() + "…" : text;
            return t.replace(/`/g, "'");
        };
        // A Problem about a whole task (two deadlines, OBS-233) is on each of its days, and said once in a report:
        // at the first of them there
        /** @type {Set<string>} */
        const told = new Set();
        const first = (/** @type {{ group?: string }} */ p) => !p.group || (!told.has(p.group) && told.add(p.group));
        problems = problems.filter(first);
        projectProblems = projectProblems.filter(first);
        for (const p of problems) {
            // A task Problem on a note that isn't a daily note links that note (addTaskProblems)
            const at = p.note ? `[[${p.note.replace(/\.md$/, "")}|${this.basename(p.note)}]]` : `[[${day(p.date)}|${this.shortDate(p.date)}]]`;
            out.push(`- ${p.lead ? `${p.lead} ` : ""}${at} line ${p.line}: \`${quote(p.title ?? p.text)}\` ${p.message}`);
        }
        // Both of a line's projects, or an invoice's, can be in one report: said once
        const once = (/** @type {string} */ line) => { if (!out.includes(line)) out.push(line); };
        for (const p of projectProblems) {
            if (p.noProject) {
                once(this.invoiceProblem(p, link, day));
                continue;
            }
            if (p.invoice || p.twice) {
                out.push(this.invoiceProblem(p, link, day));
                continue;
            }
            if (p.conflict) {
                once(this.conflictLine(p.conflict, link, quote, day));
                continue;
            }
            if (p.kind === "parent") {
                const note = this.noteLink(p.path);
                once(p.folder ? `- ${note} is filed under ${link(p.folder)}, but its \`parent\` names ${link(p.named)}; set \`parent\` to ${link(p.folder)}`
                    : `- ${note} is in no project's folder, but its \`parent\` names ${link(p.named)}; clear \`parent\`, or file the note`);
                continue;
            }
            // One fix either way round: Plainday can't tell which of the two was renamed
            if (p.kind === "folderName") {
                const whose = here && p.path === here.path ? `This ${p.area ? "area" : "project"} note's` : `${link(p.path)}'s`;
                const filed = p.above ? `filed under ${link(p.above)}` : "filed in no project";
                once(`- ${whose} folder is named ${p.folderName}, so the menus leave it out and the notes in that folder are ${filed}; give the folder and the note the same name`);
                continue;
            }
            if (p.said && here && p.path === here.path) {
                once(`- This ${here.area ? "area" : "project"} note has a task line (line ${p.line}) that ${p.said}`);
                continue;
            }
            out.push(p.message ? `- ${link(p.project)} ${p.message}`
                : `- ${link(p.project)} and ${link(p.parent)} are each inside the other (check their folders and \`parent\`); ${link(p.project)} is counted as top-level`);
        }
        const noProject = entries.filter((e) => !e.project).length;
        if (noProject) out.push(`- ${noProject} ${noProject === 1 ? "entry has" : "entries have"} no project (see Unassigned)`);
        return out;
    }

    // A link to a note, by its path, showing its name
    /**
     * @param {string} path
     * @returns {string}
     */
    noteLink(path) {
        return `[[${path.replace(/\.md$/, "")}|${this.basename(path)}]]`;
    }

    // What's wrong with a line in a periodic note (ownNoteProblems), and what to do about it. `day` names a daily
    // note's link (dayLinks).
    /**
     * @param {LineConflict} c
     * @param {NoteLink} link
     * @param {(text: string) => string} quote
     * @param {DayLink} [day]
     * @returns {string}
     */
    conflictLine(c, link, quote, day = this.dayLinks()) {
        const at = `${c.kind === "day" ? `[[${day(c.date)}|${this.shortDate(c.date)}]]` : this.noteLink(c.path)} line ${c.line}: \`${quote(c.text)}\``;
        if (c.links) return `- ${at} names ${c.links.map(link).join(" and ")}, so its time isn't counted on either; take the wrong link off`;
        const [kind, it] = c.event ? ["log", "log"] : ["task note", "note"];
        if (c.inbox) return `- ${at} links ${link(c.lineProject)}, but its ${kind} ${this.noteLink(c.note)} waits in ${this.inboxWords()}; run AddProjectLink on the line, or MoveToProject on the ${it}`;
        return `- ${at} links ${link(c.lineProject)}, but its ${kind} ${this.noteLink(c.note)} is filed under ${link(c.noteProject)}, so its time isn't counted on either; run AddProjectLink on the line, which moves the ${it} too, or MoveToProject on the ${it}`;
    }

    // Whether a Problem touches what's billed: every Problem but a mark on a sub-task, a `parent`, a
    // project note and its folder named differently (OBS-360: what it sets off is listed on its own), a ⭕
    // whose note waits in the Inbox (the time counts and bills), and a task whose lines disagree, unless
    // the disagreement is over the project (a stale forward date doesn't change a billable entry): two
    // projects on one task, or a subtask's day in another project than its note (OBS-233)
    /**
     * @param {{ kind?: string, rule?: string, conflict?: LineConflict | null }} p
     * @returns {boolean}
     */
    changesBilling(p) {
        return (!["task", "subtask", "parent", "folderName"].includes(p.kind) && !p.conflict?.inbox) || p.rule === "project" || p.rule === "subtaskProject";
    }

    // A billed entry that changed since its invoice was made, or an entry on two invoices (OBS-5). A
    // draft's change ends "rebuild it", since Rebuild fixes it. A timesheet adds an `overlap` (an entry
    // that overlaps billed time) of its own (OBS-143), which Rebuild doesn't fix. `day` names a daily note's link
    // (dayLinks).
    /**
     * @param {Pick<ProjectProblem, "invoice" | "noProject" | "problem" | "change" | "twice">} p
     * @param {NoteLink} link
     * @param {DayLink} [day]
     * @returns {string}
     */
    invoiceProblem(p, link, day = this.dayLinks()) {
        const when = (/** @type {BilledRow} */ r) => `[[${day(r.date)}|${this.shortDate(r.date)}]] ${this.formatTime(r.start)} - ${this.formatTime(r.end)}`;
        if (p.twice) {
            const [a, b] = p.twice.invoices;
            return a === b ? `- ${when(p.twice.row)} is on [[${a.name}]] twice`
                : `- ${when(p.twice.row)} is billed on both [[${a.name}]] and [[${b.name}]]`;
        }
        if (p.problem) return `- [[${p.invoice.name}]] ${p.problem}, so this project can't be invoiced until it's fixed`;
        if (p.noProject) return `- [[${p.invoice.name}]] has no project that can be read, so nothing says whose bill it is; set its \`parent\` to the project it bills`;
        const { invoice, change: c } = p;
        // A sent invoice's date is the day it was sent
        const on = invoice.status === "paid" ? invoice.paid : invoice.status === "sent" ? invoice.invoiceDate : null;
        // A gone row links its daily note in the words, where you'd look for it (Brian, 2026-10-29)
        const now = c.kind === "times" ? `now ${this.formatTime(c.entry.start)} - ${this.formatTime(c.entry.end)}`
            : c.kind === "free" ? "now 🆓"
            : c.kind === "unassigned" ? "now on no project"
            : c.kind === "project" ? `now on ${link(c.entry.project)}`
            : c.kind === "disputed" ? "now on a line with two projects, so it isn't counted"
            : c.kind === "subtask" ? "now under a nested task, so it isn't counted"
            : c.kind === "overlap" ? `and ${c.entry.date === c.row.date ? "" : `[[${day(c.entry.date)}|${this.shortDate(c.entry.date)}]] `}${this.formatTime(c.entry.start)} - ${this.formatTime(c.entry.end)} overlaps it`
            : `but now it's missing from [[${day(c.row.date)}|the daily note]]`;
        const at = c.kind === "gone" ? this.missingRow(c.row) : when(c.row);
        // An archived project's draft can't be rebuilt: Invoice never bills its time (OBS-213). A
        // missing entry is settled by putting it back as billed.
        const fix = invoice.status === "draft" && c.kind !== "overlap" && !this.isArchived(invoice.project) ? "; rebuild it"
            : c.kind === "gone" ? "; put it back there to settle it" : "";
        return `- [[${invoice.name}]] (${invoice.status}${on ? ` ${this.md(on)}` : ""}): ${at} was billed, ${now}${fix}`;
    }

    // A missing billed row as its invoice recorded it, so you can tell what to put back (Brian,
    // 2026-10-29): its day and times, then its task and note, quoted
    /**
     * @param {BilledRow} row
     * @returns {string}
     */
    missingRow(row) {
        const what = [row.task, row.note].filter(Boolean).join(": ").replace(/`/g, "'");
        return `${this.shortDate(row.date)} ${this.formatTime(row.start)} - ${this.formatTime(row.end)}${what ? ` \`${what}\`` : ""}`;
    }

    // Text for a table cell: one line, every | escaped, and a #tag or an HTML tag quoted from a task
    // or note shown as text, so it can't tag the note the table is in (a #project would make it a
    // project) or draw anything. Billing.tableText does the same for invoices. A `|` already escaped,
    // after an odd number of backslashes, stays as it is: a run of backslashes is read whole, with the
    // pipe after it.
    /**
     * @param {unknown} text
     * @returns {string}
     */
    tableText(text) {
        return String(text ?? "").replace(/\s+/g, " ").trim().replace(/\\+\|?|\|/g, (m) => (m.endsWith("|") && m.length % 2 ? `${m.slice(0, -1)}\\|` : m))
            .replace(/(^|\s)#(?=[^\s#])/g, "$1\\#").replace(/</g, "&lt;");
    }

    // A project note's timesheet (OBS-5; one table since OBS-242): every entry of the project, and of the
    // projects below it when its include_subprojects checkbox is on, billable and 🆓 together. A summary
    // line gives each kind's total (`### Billable time: 20.50 hrs · 🆓 time: 1.75 hrs`), leaving out a kind
    // the timesheet has no time of; the table has a bold row per day, newest first, then the day's
    // entries in time order (see sheet). Problems come first, when there's anything to say: its entries'
    // (see sheetEntryProblems), then its invoices' (see sheetProblems). Each part ends with a blank line.
    /**
     * @param {Model} model
     * @param {TimesheetScope} scope
     * @param {NoteLink} link
     * @returns {string[]}
     */
    timesheetLines(model, scope, link) {
        const b = model.billing;
        const on = b ? b.billing.scope(scope.path, model, this, b.index) : new Set([scope.path]);
        const entries = model.entries.filter((e) => on.has(e.project));
        const project = new Set(entries.map((e) => e.project)).size > 1;
        const billable = entries.filter((e) => e.billable), free = entries.filter((e) => !e.billable);
        const total = (/** @type {Entry[]} */ list) => `${this.hours(list.reduce((m, e) => m + this.rounded(e.minutes), 0))} hrs`;
        const own = this.sheetEntryProblems(model, on, scope.path, entries, link);
        // Problems first, as in every report (OBS-167)
        const out = this.problemsCallout([...own.lines, ...this.sheetProblems(model, on, entries, link)]);
        if (!entries.length) {
            out.push("No time entries.", "");
            return out;
        }
        const kinds = [...(billable.length ? [`Billable time: ${total(billable)}`] : []), ...(free.length ? [`🆓 time: ${total(free)}`] : [])];
        out.push(`### ${kinds.join(" · ")}`, "", ...this.sheet(model, entries, { project, link, flagged: own.flagged }), "");
        return out;
    }

    // A timesheet's own Problems (OBS-132): the lines its project's note has about the projects the
    // timesheet covers (overlaps, a misplaced 🆓, entries of 12 hours or more, a line that disagrees with
    // itself, a project's settings), but not its invoices', which sheetProblems says. { lines, flagged }:
    // flagged holds every entry a line is about, for its row's ⚠️: the entry on the line, both sides of an
    // overlap, and the entries under a task or event line a Problem is on (a stray 🆓 there, or a note
    // waiting in the Inbox). Running clocks, malformed lines, time under a sub-task and a line where
    // nothing decides aren't counted, so they have no row; only their line says so.
    /**
     * @param {Model} model
     * @param {Set<string>} on
     * @param {string} root
     * @param {Entry[]} entries
     * @param {NoteLink} link
     * @returns {{ lines: string[], flagged: Set<Entry> }}
     */
    sheetEntryProblems(model, on, root, entries, link) {
        const problems = model.problems.filter((p) => p.projects.some((x) => on.has(x)) && this.changesBilling(p));
        const projectProblems = model.projectProblems.filter((p) => !p.invoice && !p.twice && (this.changesBilling(p) || p.conflict?.inbox) && (on.has(p.project) || (p.parent && p.parent === root)));
        const at = (/** @type {string} */ path, /** @type {number} */ line) => `${path}\n${line}`;
        const named = new Set([...problems.flatMap((p) => [at(p.path, p.line), ...(p.other ? [at(p.other.path, p.other.line)] : [])]),
            ...projectProblems.filter((p) => p.conflict).map((p) => at(p.conflict.path, p.conflict.line))]);
        const about = (/** @type {Entry} */ e) => named.has(at(e.path, e.line)) || (e.context ?? []).some((c) => named.has(at(e.path, c.line)));
        return {
            lines: problems.length || projectProblems.length ? this.problemLines(model, problems, projectProblems, entries, link) : [],
            flagged: new Set(entries.filter(about)),
        };
    }

    // A timesheet's Problems (OBS-143), so every ⚠️ in it says why: what changed since an invoice billed
    // time in it, and an entry on two invoices. The lines are the project note's, from the same changes
    // (Billing.invoiceChanges). An entry that's ⚠️ for no change of its own, such as one that overlaps a billed
    // row whose entry is still there, gets a line of its own. Empty when there's nothing to say.
    /**
     * @param {Model} model
     * @param {Set<string>} on
     * @param {Entry[]} entries
     * @param {NoteLink} link
     * @returns {string[]}
     */
    sheetProblems(model, on, entries, link) {
        const b = model.billing;
        if (!b) return [];
        const mine = (/** @type {string | null | undefined} */ p) => !!p && on.has(p);
        const /** @type {string[]} */ out = [], /** @type {Set<BillingEntry>} */ explained = new Set();
        for (const invoice of b.invoices) {
            if (invoice.status === "canceled") continue;
            if (!invoice.project && b.billing.rowProjects(invoice, model, this, b.index).some(mine)) out.push(this.invoiceProblem({ invoice, noProject: true }, link));
            // Not on an archived project, whose changes are listed instead, as on its note (OBS-359)
            if (invoice.problem && !(invoice.project && this.isArchived(invoice.project))) {
                if (mine(invoice.project)) out.push(this.invoiceProblem({ invoice, problem: invoice.problem }, link));
                continue;
            }
            for (const change of b.byInvoice?.get(invoice) ?? []) {
                if (change.kind === "wording" || !(mine(invoice.project) || mine(change.row.projectPath) || mine(change.entry?.project))) continue;
                out.push(this.invoiceProblem({ invoice, change }, link));
                if (change.entry) explained.add(change.entry);
            }
        }
        for (const twice of b.ledger.twice) {
            if (mine(twice.row.projectPath) || twice.invoices.some((i) => mine(i.project))) out.push(this.invoiceProblem({ twice }, link));
        }
        const standing = this.sheetStanding(model);
        const order = (/** @type {Entry} */ x, /** @type {Entry} */ y) => x.date.localeCompare(y.date) || x.start - y.start || x.end - y.end;
        for (const e of [...entries].sort(order)) {
            const s = standing(e);
            if (explained.has(e) || !this.warned(e, s)) continue;
            const same = e.date === s.row.date && e.start === s.row.start && e.end === s.row.end;
            const kind = !same ? "overlap" : !e.billable ? "free" : "project";
            out.push(this.invoiceProblem({ invoice: s.invoice, change: { row: s.row, kind, entry: e } }, link));
        }
        return out;
    }

    // An entry's hourly rate in cents, or null when its project isn't billed by the hour
    /**
     * @param {Model} model
     * @param {Entry} e
     * @returns {number | null}
     */
    hourlyCents(model, e) {
        const m = model.money.get(e.project);
        return m?.type === "hourly" && m.rate ? Math.round(m.rate * 100) : null;
    }

    // How a timesheet's entries stand with the invoices: (entry) → Billing.standing. Only an hourly
    // project's entries are invoiced.
    /**
     * @param {Model} model
     * @returns {(e: Entry) => Standing}
     */
    sheetStanding(model) {
        const b = model.billing;
        return (e) => (!b || this.hourlyCents(model, e) === null ? { kind: "open" } : b.billing.standing(e, b.ledger));
    }

    // Whether an entry is ⚠️: changed since it was billed, or billed and now 🆓
    /**
     * @param {Entry} e
     * @param {Standing} s
     * @returns {boolean}
     */
    warned(e, s) {
        return s.kind === "changed" || (s.kind === "billed" && !e.billable);
    }

    // A timesheet's table (OBS-242). Its first column, unnamed, is each row's status:
    //   - an entry's, the first that fits: ⚠️ when it changed after it was billed, when a Problem names it
    //     (`flagged`, OBS-132), or when it's 🆓 and on an invoice (billed before it was made 🆓, until
    //     OBS-110 puts 🆓 time on invoices at no charge); 🆓 for a 🆓 entry; else the status of the
    //     invoice that billed it (✏️ draft, 🕒 sent, ✅ paid, 📄 a status of your own), or blank while
    //     it's on none (OBS-117);
    //   - a day's, from its entries' (dayMark).
    // The column is there where anything bills by the hour, and elsewhere only when a row is 🆓 or ⚠️.
    // Then Date / Time (the day's bold date, or the entry's times), Project when it shows more than one,
    // Bill (billable hours, named short for a phone's width) and 🆓, each only when the timesheet has that kind of time (an entry's hours, rounded as
    // billed, in its own; a day's total of each kind, blank when it has none), Task and Notes (with no
    // 🆓: the status column says it), and Invoice, the invoice that billed the entry, where anything bills
    // by the hour. It's about time, so it has no amounts.
    /**
     * @param {Model} model
     * @param {Entry[]} entries
     * @param {{ project: boolean, link: NoteLink, flagged?: Set<Entry> }} options
     * @returns {string[]}
     */
    sheet(model, entries, { project, link, flagged = new Set() }) {
        const billing = entries.some((e) => this.hourlyCents(model, e) !== null);
        const billable = entries.some((e) => e.billable), free = entries.some((e) => !e.billable);
        const marks = billing || free || entries.some((e) => flagged.has(e));
        const day = this.dayLinks();
        const standing = this.sheetStanding(model);
        // An entry's { mark, invoice, hourly }: hourly when an hourly invoice can bill it
        /** @type {(e: Entry) => SheetStatus} */
        const status = (e) => {
            const s = billing ? standing(e) : /** @type {Standing} */ ({ kind: "open" });
            const mark = flagged.has(e) || this.warned(e, s) ? "⚠️" : !e.billable ? "🆓" : s.kind === "open" ? "" : this.invoiceMark(s.invoice);
            return { mark, invoice: s.kind === "open" ? "" : `[[${s.invoice.name}]]`, hourly: e.billable && this.hourlyCents(model, e) !== null };
        };
        const head = [...(marks ? [""] : []), "Date / Time", ...(project ? ["Project"] : []), ...(billable ? ["Bill"] : []), ...(free ? ["🆓"] : []),
            "Task", "Notes", ...(billing ? ["Invoice"] : [])];
        const hours = (/** @type {Entry[]} */ list) => this.hours(list.reduce((m, e) => m + this.rounded(e.minutes), 0));
        // A row's hours: in Billable, then in 🆓, each column only when the timesheet has it
        const split = (/** @type {string} */ b, /** @type {string} */ f) => [...(billable ? [b] : []), ...(free ? [f] : [])];
        const days = [...new Set(entries.map((e) => e.date))].sort().reverse()
            .map((d) => ({ d, list: entries.filter((e) => e.date === d).sort((x, y) => x.start - y.start || x.end - y.end) }));
        /** @type {string[][]} */
        const rows = [];
        for (const { d, list } of days) {
            const each = list.map(status);
            const kind = (/** @type {boolean} */ want) => list.filter((e) => e.billable === want);
            const sum = (/** @type {boolean} */ want) => (kind(want).length ? `**${hours(kind(want))}**` : "");
            rows.push([...(marks ? [this.dayMark(each)] : []), `**[[${day(d)}\\|${this.dayName(d).slice(0, 3)} ${this.md(d)}]]**`, ...(project ? [""] : []),
                ...split(sum(true), sum(false)), "", "", ...(billing ? [""] : [])]);
            for (const [k, e] of list.entries()) {
                const { mark, invoice } = each[k];
                const h = hours([e]);
                rows.push([...(marks ? [mark] : []), `${this.formatTime(e.start)} - ${this.formatTime(e.end)}`, ...(project ? [this.cell(link(e.project))] : []),
                    ...split(e.billable ? h : "", e.billable ? "" : h), this.tableText(e.task), this.tableText(e.note), ...(billing ? [invoice] : [])]);
            }
        }
        return this.table(head, head.map((h, i) => (h === "Bill" || h === "🆓" ? "right" : marks && i === 0 ? "center" : null)), rows);
    }

    // A timesheet day row's status, from its entries' ({ mark, hourly }, as sheet works them out), the
    // first that fits (OBS-242, Brian 2026-11-03):
    //   - ⚠️ when any entry is ⚠️, 🆓 or not, so a problem always shows on its day;
    //   - then only its hourly entries count, the billable time an hourly invoice bills: 🆓 entries and
    //     flat-fee time never hold a day back. Blank while any of them is on no invoice (nor is one on a
    //     canceled invoice); else the earliest status among them: ✏️ draft, 🕒 sent, 📄 a status of your
    //     own (most likely sent), then ✅ paid, so a day is ✅ only when every one is paid;
    //   - a day with no hourly entries is 🆓 when every entry is 🆓, and blank otherwise.
    /**
     * @param {SheetStatus[]} rows
     * @returns {string}
     */
    dayMark(rows) {
        if (rows.some((r) => r.mark === "⚠️")) return "⚠️";
        const hourly = rows.filter((r) => r.hourly).map((r) => r.mark);
        if (!hourly.length) return rows.length && rows.every((r) => r.mark === "🆓") ? "🆓" : "";
        if (hourly.some((m) => m === "" || m === TimeReport.INVOICE_MARK.canceled)) return "";
        return ["✏️", "🕒", "📄"].find((m) => hourly.includes(m)) ?? "✅";
    }

    // An invoice's status as its mark (📄 for a status of your own)
    /**
     * @param {Invoice} invoice
     * @returns {string}
     */
    invoiceMark(invoice) {
        return /** @type {Record<string, string>} */ (TimeReport.INVOICE_MARK)[invoice.status] ?? "📄";
    }

    // A project note's invoices (OBS-117): the project's and its sub-projects', newest first, each with
    // its status mark in an unnamed first column, then a Total of all but the canceled ones. Hours and
    // Total are the invoice's own `hours` and `total`.
    /**
     * @param {Model} model
     * @param {ProjectScope} scope
     * @param {NoteLink} link
     * @returns {string[]}
     */
    invoiceLines(model, scope, link) {
        const b = model.billing;
        if (!b) return [];
        const set = this.subtree(scope.path, model.parent);
        const list = b.invoices.filter((i) => i.project && set.has(i.project))
            .sort((x, y) => (y.invoiceDate ?? "").localeCompare(x.invoiceDate ?? "") || y.number.localeCompare(x.number, undefined, { numeric: true }));
        if (!list.length) return [];
        const project = new Set(list.map((i) => i.project)).size > 1;
        const minutes = (/** @type {Invoice} */ i) => (i.hours === null ? null : Math.round(i.hours * 60));
        const cents = (/** @type {Invoice} */ i) => (i.total === null ? null : Math.round(i.total * 100));
        const live = list.filter((i) => i.status !== "canceled");
        const head = ["", "Invoice", ...(project ? ["Project"] : []), "Date", "Period", "Hours", "Total"];
        return this.table(head, head.map((h, k) => (h === "Hours" || h === "Total" ? "right" : k === 0 ? "center" : null)), [
            ...list.map((i) => [
                this.invoiceMark(i), `[[${i.name}]]`, ...(project ? [this.cell(link(i.project))] : []),
                i.invoiceDate ? this.shortDate(i.invoiceDate) : "",
                i.periodStart && i.periodEnd ? `${this.md(i.periodStart)} – ${this.shortDate(i.periodEnd)}` : "",
                minutes(i) === null ? "" : this.hours(minutes(i)), cents(i) === null ? "" : this.money(cents(i)),
            ]),
            ["", "**Total**", ...(project ? [""] : []), "", "", `**${this.hours(live.reduce((s, i) => s + (minutes(i) ?? 0), 0))}**`,
                `**${this.money(live.reduce((s, i) => s + (cents(i) ?? 0), 0))}**`],
        ]);
    }

    // The block, markers included, for { kind: "project", path, area } or { kind: "period", unit, key };
    // either can carry `linkTarget(unit, key)`, the link text for a weekly or monthly note (its name,
    // or its full path when another note has the same name).
    // `link(path)` makes a project or area link (see reportLink; defaults to [[basename]]); inside
    // a table its `|` is escaped (see cell).
    /**
     * @param {Model} model
     * @param {ReportScope} scope
     * @param {string} stamp
     * @param {NoteLink} [link]
     * @returns {string}
     */
    render(model, scope, stamp, link = (p) => `[[${this.basename(p)}]]`) {
        // A project's timesheet link opens the block, beside when it was updated
        const top = scope.kind === "project" && scope.sheet ? `[[${scope.sheet}|Timesheet]] | *Updated ${stamp}*` : `*Updated ${stamp}*`;
        const out = [TimeReport.START, top, ""];
        // Problems only when there's something to say (OBS-133), and then first, right under the
        // Updated line, where they can't be missed below a long table (OBS-167)
        const problems = (/** @type {Scoped} */ mine) => out.push(...this.problemsCallout(this.problemLines(model, mine.problems, mine.projectProblems, mine.entries, link, scope.kind === "project" ? scope : null)));

        // A period's Problems, then its Earnings, when anything bills, then its Hours (OBS-133)
        if (scope.kind === "period") {
            const mine = this.inScope(model, scope);
            problems(mine);
            const earnings = scope.unit === "year" ? this.yearTable(model, mine.entries, scope, link, "earned") : this.earnedTable(model, mine.entries, link, scope);
            if (earnings.length) out.push("### Earnings", "", ...earnings, "");
            const hours = !mine.entries.length ? ["No time entries."]
                : scope.unit === "year" ? this.yearTable(model, mine.entries, scope, link, "hours")
                : scope.unit === "week" ? this.weekDaysTable(model, mine.entries, scope, link)
                : this.monthWeeksTable(model, mine.entries, scope, link);
            out.push("### Hours", "", ...hours, "");
        } else if (scope.kind !== "timesheet") {
            const mine = this.inScope(model, scope);
            problems(mine);
            const summary = this.summaryLines(model, mine.entries, scope.path);
            if (summary.length) out.push(...summary, "");
            out.push(...this.projectTables(model, mine.entries, scope, link), "");
            const invoices = this.invoiceLines(model, scope, link);
            if (invoices.length) out.push("### Invoices", "", ...invoices, "");
        } else {
            // Its own note, not the project's: a long table in a note costs every keystroke typed in it
            // (OBS-5 measured about 0.05 ms a row), and nobody types in a timesheet
            out.push(...this.timesheetLines(model, scope, link));
        }
        while (out.at(-1) === "") out.pop();
        // A table or callout ends with a blank line, so the end marker can't read as a row or line of it
        if (/^[|>]/.test(out.at(-1))) out.push("");
        // Nothing between the markers may open a comment or look like a marker, or the next run can't find the block
        const body = out.slice(1).map((l) => this.defuse(l));
        return [TimeReport.START, ...body, TimeReport.END].join("\n");
    }

    // A report's Problems as a callout, then a blank line, so what follows isn't drawn inside it;
    // [] with nothing to say
    /**
     * @param {string[]} lines
     * @returns {string[]}
     */
    problemsCallout(lines) {
        return lines.length ? [TimeReport.PROBLEMS, ...lines.map((l) => `> ${l}`), ""] : [];
    }

    // ---------------------------------------------------------------- a table's own settings (OBS-238, OBS-413)
    // Better Markdown Tables keeps a table's settings, such as a freeze, in hidden comments before its first
    // column's name. Before a block or an invoice is written, each new table's header gets the comments its
    // old one started with, matched by the heading above it, so a freeze you set stays. What they say is
    // that plugin's business. The system writes none of its own, and a table of yours outside the block is
    // never touched.

    // The hidden comments a header row starts with, as written, or "". Not ones that could hide the block's
    // end or run once they're written back: Templater's `<%`, or one kind of comment inside the other.
    /**
     * @param {string} header
     * @returns {string}
     */
    headerComments(header) {
        const text = (this.tableCells(header)[0] ?? "").match(TimeReport.HEADER_COMMENTS)?.[0].trim() ?? "";
        const mixed = (text.match(/<!--.*?-->|%%.*?%%/g) ?? []).some((c) => (c.startsWith("%%") ? /<!--|-->/ : /%%/).test(c));
        return mixed || text.includes("<%") ? "" : text;
    }

    // How a table's heading is known from run to run: its numbers don't count (a timesheet's carry its
    // totals), and a timesheet's summary line is one heading whatever kinds of time it names, so its table
    // keeps its comments when its first 🆓 entry comes in (OBS-242)
    /**
     * @param {string} line
     * @returns {string}
     */
    tableHeading(line) {
        const h = line.trim().replace(/\d[\d.,]*/g, "#").replace(/\s+/g, " ");
        return TimeReport.SHEET_HEADINGS.test(h) ? TimeReport.SHEET_HEADING : h;
    }

    // The tables in `lines`, each with the heading above it (tableHeading): [{ at (its first row), end (its
    // last), heading }].
    /**
     * @param {string[]} lines
     * @returns {TableAt[]}
     */
    tablesIn(lines) {
        /** @type {TableAt[]} */
        const out = [];
        const row = (/** @type {number} */ j) => /^\s*\|/.test(lines[j] ?? "");
        let heading = "";
        for (let i = 0; i < lines.length; i++) {
            const t = lines[i].trim();
            if (/^#{1,6}\s/.test(t)) { heading = this.tableHeading(t); continue; }
            if (!row(i)) continue;
            let end = i;
            while (row(end + 1)) end++;
            out.push({ at: i, end, heading });
            i = end;
        }
        return out;
    }

    // The hidden comments the tables in `lines` start with: Map(heading → [headerComments, …]), in order
    /**
     * @param {string[]} lines
     * @returns {Map<string, string[]>}
     */
    commentsIn(lines) {
        /** @type {Map<string, string[]>} */
        const out = new Map();
        for (const { at, heading } of this.tablesIn(lines)) {
            if (!out.has(heading)) out.set(heading, []);
            out.get(heading).push(this.headerComments(lines[at]));
        }
        return out;
    }

    // A row's cells as written, padding included: a `\` escapes the character after it
    /**
     * @param {string} line
     * @returns {string[]}
     */
    tableCells(line) {
        const text = line.trimEnd(), /** @type {string[]} */ out = [];
        let from = text.length - text.trimStart().length;
        if (text[from] === "|") from++;
        for (let i = from; i < text.length; i++) {
            if (text[i] === "\\") i++;
            else if (text[i] === "|") { out.push(text.slice(from, i)); from = i + 1; }
        }
        if (text.slice(from).trim()) out.push(text.slice(from));
        return out;
    }

    // `lines`, new ones, with each table's header started by the comments in `old` (commentsIn of what's
    // there now). A table matches the old one under the same heading, the first with the first. A table
    // that gets some is written again through `table`, so it stays padded.
    /**
     * @param {string[]} lines
     * @param {Map<string, string[]>} old
     * @returns {string[]}
     */
    withComments(lines, old) {
        const out = lines.slice();
        /** @type {Map<string, number>} */
        const seen = new Map();
        for (const { at, end, heading } of this.tablesIn(lines)) {
            const n = seen.get(heading) ?? 0;
            seen.set(heading, n + 1);
            const comments = old.get(heading)?.[n];
            if (!comments) continue;
            const rows = out.slice(at, end + 1).map((l) => this.tableCells(l).map((c) => c.trim()));
            if (rows.length < 2 || !rows[1].every((c) => /^:?-+:?$/.test(c))) continue;
            // A row with more cells than the table has columns (a `\\|` typed in a description) is left as written
            if (rows.some((r) => r.length > rows[1].length)) continue;
            const align = rows[1].map((c) => (c.startsWith(":") ? (c.endsWith(":") ? "center" : "left") : c.endsWith(":") ? "right" : null));
            out.splice(at, end - at + 1, ...this.table(rows[0], align, rows.slice(2), { comments }));
        }
        return out;
    }

    // `block` with its tables' own settings kept, from the block in `content` (the note as it is now)
    /**
     * @param {string} block
     * @param {string} content
     * @returns {string}
     */
    keepComments(block, content) {
        const lines = this.lines(String(content ?? ""));
        const { blocks, starts, ends } = this.scan(lines);
        if (starts.length !== 1 || ends.length !== 1 || blocks.length !== 1) return block;
        return this.withComments(this.lines(block), this.commentsIn(lines.slice(blocks[0].start, blocks[0].end + 1))).join("\n");
    }

    // ---------------------------------------------------------------- writing the block

    // Where the block goes in `content`: { start, end, text, inserted } (character offsets to
    // replace), or { error }. An existing block is replaced. Otherwise it goes right under `heading`
    // if the note has it, else at the end under a new `heading` (with `heading` null, at the end on
    // its own, as in a timesheet). Never anywhere else.
    /**
     * @param {string} content
     * @param {string} block
     * @param {{ heading?: string | null }} [options]
     * @returns {TextEdit | EditError}
     */
    placeBlock(content, block, { heading = TimeReport.HEADING } = {}) {
        const nl = content.includes("\r\n") ? "\r\n" : "\n";
        const lines = content.split("\n");            // keeps any \r, so offsets stay exact
        const offset = (/** @type {number} */ n) => lines.slice(0, n).reduce((sum, l) => sum + l.length + 1, 0);
        const endOf = (/** @type {number} */ n) => offset(n) + lines[n].replace(/\r$/, "").length;
        const text = (/** @type {string} */ s) => s.replace(/\r?\n/g, nl);
        const { hidden, starts, ends, unclosed } = this.scan(lines.map((l) => l.replace(/\r$/, "")));
        const blank = (/** @type {number} */ j) => lines[j].trim() === "";

        if (starts.length || ends.length) {
            if (starts.length !== 1 || ends.length !== 1 || ends[0] < starts[0]) {
                return { error: "The time:start / time:end markers are missing, repeated or out of order; fix them and run it again" };
            }
            return { start: offset(starts[0]), end: endOf(ends[0]), text: text(block), inserted: false };
        }

        // A new block would land inside it, and the next run couldn't find it
        if (unclosed.length) {
            return { error: `Line ${unclosed[0].line + 1} opens a ${unclosed[0].what} that never closes; close it and run it again` };
        }

        const h = heading ? lines.findIndex((l, j) => !hidden[j] && l.trim().toLowerCase() === heading.toLowerCase()) : -1;
        if (h !== -1) {
            const here = endOf(h);
            const tail = h + 1 < lines.length && !blank(h + 1) ? nl : "";
            return { start: here, end: here, text: nl + nl + text(block) + tail, inserted: true };
        }
        const trailing = content.match(/(\r?\n)*$/)[0].split("\n").length - 1;
        const lead = content.trim() ? nl.repeat(Math.max(0, 2 - trailing)) : "";
        return { start: content.length, end: content.length, text: `${lead}${heading ? heading + nl + nl : ""}${text(block)}${nl}`, inserted: true };
    }

    // The report's heading before OBS-133, "## Time tracking", or "## Time report" in another case,
    // renamed "## Time Report": the heading right above the block (only blank or hidden lines between
    // them), or, in a note with no block yet, the first one ("## Time report" before "## Time tracking"),
    // which the block then goes under instead of a second heading. Never when another heading in the
    // note already reads "## Time Report", in any case. Only the heading's text changes, so no line
    // moves. Returns the edit { start, end, text }, or null.
    /**
     * @param {string} content
     * @returns {TextEdit | null}
     */
    renameHeading(content) {
        const lines = content.split("\n");
        const { hidden, starts, ends } = this.scan(lines.map((l) => l.replace(/\r$/, "")));
        const is = (/** @type {number} */ j, /** @type {string} */ heading) => !hidden[j] && lines[j].trim().toLowerCase() === heading.toLowerCase();
        const either = (/** @type {number} */ j) => is(j, TimeReport.HEADING) || is(j, TimeReport.OLD_HEADING);
        let h = -1;
        if (starts.length) {
            let j = starts[0] - 1;
            while (j >= 0 && (hidden[j] || !lines[j].trim())) j--;
            if (j >= 0 && either(j)) h = j;
        } else if (!ends.length) {
            h = lines.findIndex((l, j) => is(j, TimeReport.HEADING));
            if (h === -1) h = lines.findIndex((l, j) => is(j, TimeReport.OLD_HEADING));
        }
        if (h === -1 || lines[h].trim() === TimeReport.HEADING) return null;
        if (lines.some((l, j) => j !== h && is(j, TimeReport.HEADING))) return null;
        const indent = lines[h].match(/^\s*/)[0].length;
        const start = lines.slice(0, h).reduce((sum, l) => sum + l.length + 1, 0) + indent;
        return { start, end: start + lines[h].trim().length, text: TimeReport.HEADING };
    }

    // What writing `block` does to `content`, as edits applied one after another, each against the
    // content the ones before it left: the old heading renamed, a blank line above the heading, then
    // the block placed (unless `onlyIfChanged` and it's the same apart from its Updated line). [] when
    // there's nothing to do, or { error }. writeBlock applies them; tests/demo/renderReports.mjs too.
    // With `heading` false (a timesheet), the heading above the block goes instead (dropHeading), a new
    // block gets none, and the note gets its class if it hasn't (sheetClass). The block's tables keep the
    // settings the block that's there now holds (keepComments), before they're compared.
    /**
     * @param {string} content
     * @param {string} block
     * @param {{ onlyIfChanged?: boolean, heading?: boolean }} [options]
     * @returns {TextEdit[] | EditError}
     */
    blockEdits(content, block, { onlyIfChanged = true, heading = true } = {}) {
        const apply = (/** @type {string} */ c, /** @type {TextEdit} */ edit) => c.slice(0, edit.start) + edit.text + c.slice(edit.end);
        /** @type {TextEdit[]} */
        const edits = [];
        let current = content;
        /** @type {((c: string) => TextEdit | null)[]} */
        const steps = heading ? [(c) => this.renameHeading(c), (c) => this.blankLineAbove(c)] : [(c) => this.sheetClass(c), (c) => this.dropHeading(c)];
        for (const step of steps) {
            const edit = step(current);
            if (edit) { edits.push(edit); current = apply(current, edit); }
        }
        block = this.keepComments(block, current);
        if (!(onlyIfChanged && this.sameBlock(current, block))) {
            const place = this.placeBlock(current, block, { heading: heading ? TimeReport.HEADING : null });
            if (place.error) return place;
            edits.push(place);
        }
        return edits;
    }

    // A timesheet's report has no heading (OBS-167): the "## Time Report" (or older) heading right
    // above its block, with only blank lines between them, goes, along with those blank lines.
    // Returns the edit { start, end, text }, or null.
    /**
     * @param {string} content
     * @returns {TextEdit | null}
     */
    dropHeading(content) {
        const lines = content.split("\n");
        const { hidden, starts } = this.scan(lines.map((l) => l.replace(/\r$/, "")));
        if (starts.length !== 1) return null;
        let j = starts[0] - 1;
        while (j >= 0 && !hidden[j] && !lines[j].trim()) j--;
        const heading = j >= 0 && !hidden[j] && [TimeReport.HEADING, TimeReport.OLD_HEADING].some((h) => lines[j].trim().toLowerCase() === h.toLowerCase());
        if (!heading) return null;
        const offset = (/** @type {number} */ n) => lines.slice(0, n).reduce((sum, l) => sum + l.length + 1, 0);
        return { start: offset(j), end: offset(starts[0]), text: "" };
    }

    // Room to add things above the report (tasks at the top of a weekly or monthly note): the
    // "## Time report" heading always has a blank line above it. Returns the insertion
    // { start, end, text } that adds one, or null when it's already there (or there's no heading).
    /**
     * @param {string} content
     * @param {string} [heading]
     * @returns {TextEdit | null}
     */
    blankLineAbove(content, heading = TimeReport.HEADING) {
        const nl = content.includes("\r\n") ? "\r\n" : "\n";
        const lines = content.split("\n");
        const { hidden } = this.scan(lines.map((l) => l.replace(/\r$/, "")));
        const h = lines.findIndex((l, j) => !hidden[j] && l.trim().toLowerCase() === heading.toLowerCase());
        if (h === -1 || (h > 0 && lines[h - 1].trim() === "")) return null;
        if (h === 0) return { start: 0, end: 0, text: nl };
        const prev = lines[h - 1];
        const endOfPrev = lines.slice(0, h - 1).reduce((sum, l) => sum + l.length + 1, 0) + prev.replace(/\r$/, "").length;
        return { start: endOfPrev, end: endOfPrev, text: nl };
    }

    // Saved folds after replacing old[start, end) with `text`: folds after the change move with
    // it, folds around it stretch, folds that start inside a replaced block go
    /**
     * @param {Fold[]} folds
     * @param {string} content
     * @param {number} start
     * @param {number} end
     * @param {string} text
     * @returns {Fold[]}
     */
    shiftFolds(folds, content, start, end, text) {
        const newlines = (/** @type {string} */ s) => (s.match(/\n/g) ?? []).length;
        const first = newlines(content.slice(0, start));
        const last = newlines(content.slice(0, end));
        // A change inside one line (a heading renamed) moves no line, so a fold on it stays
        if (first === last && !newlines(text)) return folds.slice();
        const delta = newlines(text) - newlines(content.slice(start, end));
        /** @type {Fold[]} */
        const moved = [];
        for (const f of folds) {
            if (f.from === 0 && f.to === 0) moved.push(f);                                   // collapsed frontmatter
            else if (f.to < first) moved.push(f);
            else if (f.from > last) moved.push({ from: f.from + delta, to: f.to + delta });
            else if (start === end) moved.push(f.to === first ? f : { from: f.from, to: f.to + delta }); // inserted after line `first`
            else if (f.from < first) moved.push(f.to >= last ? { from: f.from, to: f.to + delta } : f); // starts above the block
            // folds that start inside the old block go with it
        }
        return moved;
    }

    // Same block apart from the "Updated" line
    /**
     * @param {string} content
     * @param {string} block
     * @returns {boolean}
     */
    sameBlock(content, block) {
        const lines = this.lines(content);
        const { blocks, starts, ends } = this.scan(lines);
        if (starts.length !== 1 || ends.length !== 1 || blocks.length !== 1) return false;
        // Line 1 says when it was updated (after the timesheet link, on a project): that alone isn't a change
        const strip = (/** @type {string[]} */ ls) => ls.map((l, i) => (i === 1 ? l.replace(/\*Updated [^*]*\*/, "*Updated*") : l)).join("\n");
        return strip(lines.slice(blocks[0].start, blocks[0].end + 1)) === strip(this.lines(block));
    }

    /**
     * @param {string} content
     * @returns {boolean}
     */
    hasBlock(content) {
        return this.scan(this.lines(content)).starts.length > 0;
    }

    // ---------------------------------------------------------------- toggle hotkey
    // Used by the ToggleTimeEntry command (toggleTimeEntry.js).

    // The task or event (a checkbox line) the cursor is on or under, or -1
    // The task or event line `cursorLine` is on or under: the top of its nest (nestTop; rule 5, OBS-193), when
    // that's a checklist line or a meeting line in the form used before August 2025, else -1. A sub-task's
    // clock is its task's.
    /**
     * @param {string[]} lines
     * @param {number} cursorLine
     * @returns {number}
     */
    anchorLine(lines, cursorLine) {
        const line = lines[cursorLine];
        if (line === undefined || line.trim() === "") return -1;
        const top = this.nestTop((n) => lines[n], cursorLine);
        const t = lines[top];
        return /^\s*[-*+]\s+\[.\]/.test(t) || this.classify(t).kind === "event" ? top : -1;
    }

    // Last line of a task's sub-bullets, across blank lines between them, and comment-only lines no deeper
    // than the task (one indented under it is part of it)
    /**
     * @param {string[]} lines
     * @param {number} anchor
     * @returns {number}
     */
    subtreeEnd(lines, anchor) {
        const w = this.indentWidth(lines[anchor]);
        let k = anchor;
        for (let j = anchor + 1; j < lines.length; j++) {
            if (lines[j].trim() === "" || (this.commentOnly(lines[j]) && this.indentWidth(lines[j]) <= w)) continue;
            if (this.indentWidth(lines[j]) <= w) break;
            k = j;
        }
        return k;
    }

    // A line that shows nothing: only a %% %% or <!-- --> comment, or whitespace
    /**
     * @param {string} line
     * @returns {boolean}
     */
    commentOnly(line) {
        return /^\s*(?:%%[^%]*%%|<!--[\s\S]*?-->)\s*$/.test(line);
    }

    // The top of the nest line `i` sits in (rule 5, OBS-193): the outermost checklist line that `i` is
    // nested under, an event included, and a meeting line in the form days used before August 2025 too
    // (rule 1: an event is told by its form), else `i`. Plain bullets and indented text between are
    // skipped, as parseNote skips them, and so are blank and comment-only lines; a paragraph or heading
    // at the left edge ends the walk. `lineAt(n)` gives line n, so an editor's lines are read one at a
    // time, never the whole note. Pure.
    /**
     * @param {(n: number) => string | undefined} lineAt
     * @param {number} i
     * @returns {number}
     */
    nestTop(lineAt, i) {
        const isBox = (/** @type {string} */ l) => /^\s*[-*+]\s+\[.\]/.test(l);
        let top = i, width = this.indentWidth(lineAt(i));
        for (let j = i - 1; j >= 0 && width > 0; j--) {
            const l = lineAt(j);
            if (l === undefined) break;
            if (!l.trim() || this.commentOnly(l)) continue;
            const w = this.indentWidth(l);
            if (w >= width) continue;
            width = w;
            if (isBox(l)) top = j;
            else if (w === 0) {
                if (this.classify(l).kind === "event") top = j;
                break;
            }
        }
        return top;
    }

    // The task line a command acts on from line `i` (Brian, 11/9, OBS-254): `i` itself when it's a checklist line,
    // else the nearest checklist line it's nested under, else `i`. Plain bullets and indented text between are
    // skipped, as nestTop skips them. topOf stays the top, for the timer and for where time counts. Pure.
    /**
     * @param {(n: number) => string | undefined} lineAt
     * @param {number} i
     * @returns {number}
     */
    taskAt(lineAt, i) {
        return /^\s*[-*+]\s+\[.\]/.test(lineAt(i) ?? "") ? i : this.parentAt(lineAt, i) ?? i;
    }

    // The checklist line that line `i` is nested under most closely, an event included, or null for a line
    // nested under none. Walked as nestTop walks. Pure.
    /**
     * @param {(n: number) => string | undefined} lineAt
     * @param {number} i
     * @returns {number | null}
     */
    parentAt(lineAt, i) {
        const top = this.nestTop(lineAt, i);
        if (top === i) return null;
        let width = this.indentWidth(lineAt(i) ?? "");
        for (let j = i - 1; j > top; j--) {
            const l = lineAt(j);
            if (l === undefined) break;
            if (!l.trim() || this.commentOnly(l)) continue;
            const w = this.indentWidth(l);
            if (w >= width) continue;
            width = w;
            if (/^\s*[-*+]\s+\[.\]/.test(l)) return j;
        }
        return top;
    }

    // Line `i` through nestTop, for every command (rule 5): { at, line, box, event }, the top's index and
    // text, its checkbox character (null for a line with none) and what kind of event it is (eventKind;
    // null for a task). `lines` is an array, or a function giving line n.
    /**
     * @param {string[] | ((n: number) => string)} lines
     * @param {number} i
     * @returns {{ at: number, line: string, box: string | null, event: EventKind }}
     */
    topOf(lines, i) {
        const lineAt = typeof lines === "function" ? lines : (/** @type {number} */ n) => lines[n];
        const at = this.nestTop(lineAt, i);
        const line = lineAt(at);
        return { at, line, box: line.match(/^\s*[-*+]\s+\[(.)\]/)?.[1] ?? null, event: this.eventKind(line) };
    }

    // What kind of event a line is, told by its form (rule 1), or null for a task or anything else:
    // "event" for a [<] line; "forwarded" for a [>] line the calendar sync wrote when the event moved,
    // its date in front and then the event's time and a tab; "canceled" for a [-] line it wrote, the
    // event's time and a tab first; "meeting" for a line in the form days used before August 2025, at
    // the left edge with no bullet and its time first (classify's "event").
    /**
     * @param {string} line
     * @returns {EventKind}
     */
    eventKind(line) {
        const m = line.match(/^\s*[-*+]\s+\[(.)\]\s*(.*)$/);
        if (!m) return this.classify(line).kind === "event" ? "meeting" : null;
        const [, box, body] = m;
        if (box === "<") return "event";
        if (box === ">" && /^\[\[[^\]]*\]\]\s+(?:all day|\d{1,2}:\d{2}\s?[ap]m)\t/i.test(body)) return "forwarded";
        if (box === "-" && /^(?:all day|\d{1,2}:\d{2}\s?[ap]m)\t/i.test(body)) return "canceled";
        return null;
    }

    // A task's running entries: every one under it, a sub-task's included (rule 5, OBS-193)
    /**
     * @param {string[]} lines
     * @param {number} anchor
     * @param {number[]} [all]
     * @returns {number[]}
     */
    ownOpenLines(lines, anchor, all = this.openLines(lines)) {
        const last = this.subtreeEnd(lines, anchor);
        return all.filter((i) => i > anchor && i <= last && this.anchorLine(lines, i) === anchor);
    }

    /**
     * @param {string[]} lines
     * @param {number} [from]
     * @param {number} [to]
     * @returns {number[]}
     */
    openLines(lines, from = 0, to = lines.length - 1) {
        const { visible, hidden, blocks } = this.scan(lines);
        /** @type {number[]} */
        const out = [];
        for (let i = from; i <= to; i++) {
            if (hidden[i] || blocks.some((b) => i >= b.start && i <= b.end)) continue;
            if (this.classify(visible[i]).kind === "open") out.push(i);
        }
        return out;
    }

    // { from, to, text, cursor } to add "- 9:01am - " under the task, above its first sub-task or else
    // at the end of its sub-bullets (or on the empty bullet the cursor is on), or { error }
    /**
     * @param {string[]} lines
     * @param {number} cursorLine
     * @param {string} now
     * @returns {EntryEdit | EditError}
     */
    startEntry(lines, cursorLine, now) {
        const anchor = this.anchorLine(lines, cursorLine);
        if (anchor === -1) return { error: "Put the cursor on a task or event" };
        const running = this.ownOpenLines(lines, anchor);
        if (running.length) return { error: `Already running since ${this.classify(this.scan(lines).visible[running[0]]).entry[1]}` };
        const last = this.subtreeEnd(lines, anchor);

        // An empty bullet you just typed directly under the task gets the entry; anywhere deeper
        // (under a plain bullet) the entry wouldn't count, so it goes at the task's own level
        const empty = lines[cursorLine].match(/^(\s*)[-*+]\s*$/);
        const parentOf = (/** @type {number} */ j) => {
            const w = this.indentWidth(lines[j]);
            for (let k = j - 1; k >= 0; k--) if (lines[k].trim() && this.indentWidth(lines[k]) < w) return k;
            return -1;
        };
        if (cursorLine !== anchor && empty && parentOf(cursorLine) === anchor) {
            const entry = `${empty[1]}- ${now} - `;
            return { from: { line: cursorLine, ch: 0 }, to: { line: cursorLine, ch: lines[cursorLine].length }, text: entry, cursor: { line: cursorLine, ch: entry.length } };
        }
        const child = lines.slice(anchor + 1, last + 1).find((l) => l.trim() !== "" && !this.commentOnly(l));
        const indent = child ? child.match(/^\s*/)[0] : lines[anchor].match(/^\s*/)[0] + "\t";
        const entry = `${indent}- ${now} - `;
        // The task's own entries read best above its sub-tasks: the entry goes just before the
        // first sub-task, after any end time, entries and notes; with no sub-tasks, at the end
        let after = last;
        if (child) {
            const isBox = (/** @type {string} */ l) => /^\s*[-*+]\s+\[.\]/.test(l);
            const sub = lines.findIndex((l, j) => j > anchor && j <= last && isBox(l) && this.indentWidth(l) === this.indentWidth(child));
            if (sub !== -1) after = sub - 1;
        }
        const pos = { line: after, ch: lines[after].length };
        return { from: pos, to: pos, text: "\n" + entry, cursor: { line: after + 1, ch: entry.length } };
    }

    // { line, text } replacing the running entry's line with its end time filled in, or { error }.
    // Picks the entry on the cursor line, else the one under the cursor's task, else the note's only one.
    /**
     * @param {string[]} lines
     * @param {number} cursorLine
     * @param {string} now
     * @returns {EntryEdit | EditError}
     */
    stopEntry(lines, cursorLine, now) {
        const all = this.openLines(lines);
        let target = all.includes(cursorLine) ? cursorLine : null;
        if (target === null) {
            const anchor = this.anchorLine(lines, cursorLine);
            const under = anchor === -1 ? [] : all.filter((i) => i > anchor && i <= this.subtreeEnd(lines, anchor));
            if (under.length > 1) return { error: "More than one running entry here; put the cursor on one" };
            if (under.length === 1) target = under[0];
        }
        if (target === null) {
            if (!all.length) return { error: "No running time entry in this note" };
            if (all.length > 1) return { error: `${all.length} running entries in this note; put the cursor on one` };
            target = all[0];
        }
        const raw = lines[target];
        const m = raw.match(TimeReport.BULLET)?.[3].trim().match(TimeReport.ENTRY);
        if (m) {
            const [, lead, mark] = raw.match(TimeReport.BULLET);
            const note = (m[3] ?? "").trim();
            return { line: target, text: `${lead}${mark} ${m[1]} - ${now}${note ? ": " + note : ""}` };
        }
        // A comment on the line (`- 9:00am - %%billable%%`): the end time goes after the dash,
        // and the rest of the line stays as it is
        const start = raw.match(TimeReport.ENTRY_START);
        if (!start) return { error: "A comment on this entry is in the way; fill in its end time by hand" };
        const rest = raw.slice(start[0].length);
        return { line: target, text: `${start[1]}${start[2]} - ${now}${rest && !rest.startsWith(":") ? " " : ""}${rest}` };
    }

    // What the hotkey does with the task or event the cursor is on or under:
    //   { action: "start" | "stop", edit (startEntry's or stopEntry's), summary } — no entries or all
    //     stopped starts one; its one running entry stops (the entry on the cursor's line wins);
    //   { jump: { line, ch }, summary } — stopping now would make an entry of LONG_MINUTES or
    //     more, which is almost never right: go to the entry to type its end time instead;
    //   { choose: [{ line, label }] } — several running entries: toggle the line picked;
    //   { pick: true } — no task here: pick one from today's daily note (toggleChoices);
    //   { error }.
    // `daysAgo` is how many days before today the note's date is (0 for today, or a note that
    // isn't a daily note). With `canStart` false (a note other than today's daily note, where the
    // report wouldn't count the time), a start becomes { pick: true, elsewhere: true }: the dropdown
    // of today's note instead. Stops still work.
    /**
     * @param {string[]} lines
     * @param {number} cursorLine
     * @param {string} now
     * @param {number} [daysAgo]
     * @param {boolean} [canStart]
     * @returns {Toggle}
     */
    toggleEntry(lines, cursorLine, now, daysAgo = 0, canStart = true) {
        const all = this.openLines(lines);
        if (all.includes(cursorLine)) return this.stopToggle(lines, cursorLine, now, daysAgo);
        const anchor = this.anchorLine(lines, cursorLine);
        if (anchor === -1) return { pick: true };
        const running = this.ownOpenLines(lines, anchor, all);
        if (running.length === 1) return this.stopToggle(lines, running[0], now, daysAgo);
        if (running.length > 1) {
            const { visible } = this.scan(lines);
            return { choose: running.map((i) => ({ line: i, label: `Stop ${this.timerLabel(lines, visible, i)}` })) };
        }
        if (!canStart) return { pick: true, elsewhere: true };
        const edit = this.startEntry(lines, cursorLine, now);
        if (edit.error) return edit;
        // An open task that gets a timer is started: [ ] becomes [/], which stays after it stops.
        // Events ([<]) and every other status are left alone.
        const open = lines[anchor].match(/^(\s*[-*+]\s+)\[ \](.*)$/);
        const status = open ? { line: anchor, text: `${open[1]}[/]${open[2]}` } : undefined;
        return { action: "start", edit, ...(status && { status }), summary: `Started ${now}: ${this.itemLabel(this.scan(lines).visible[anchor])}` };
    }

    /**
     * @param {string[]} lines
     * @param {number} line
     * @param {string} now
     * @param {number} daysAgo
     * @returns {Toggle}
     */
    stopToggle(lines, line, now, daysAgo) {
        const { visible } = this.scan(lines);
        const start = this.classify(visible[line]).entry[1];
        // Minutes it would run. In today's note an end before the start runs past midnight.
        let span = daysAgo * 1440 + this.minutes(now) - this.minutes(start);
        if (daysAgo === 0 && span < 0) span += 1440;
        if (span < 0 || span >= TimeReport.LONG_MINUTES) {
            const ago = daysAgo > 0 ? ` (${daysAgo} day${daysAgo === 1 ? "" : "s"} ago)` : "";
            return { jump: this.lineCursor(lines, line), summary: `Running since ${start}${ago}: type its end time` };
        }
        const edit = this.stopEntry(lines, line, now);
        if (edit.error) return edit;
        const anchor = this.anchorLine(lines, line);
        const task = anchor === -1 ? "" : `: ${this.itemLabel(visible[anchor])}`;
        return { action: "stop", edit, summary: `Stopped ${start} - ${now}${task}` };
    }

    // Where the cursor goes on a line you jump to: right after the dash on an entry, where its end
    // time is typed, else the end of the line
    /**
     * @param {string[]} lines
     * @param {number} line
     * @returns {Cursor}
     */
    lineCursor(lines, line) {
        const start = this.classify(lines[line]).kind !== "entry" ? lines[line].match(TimeReport.ENTRY_START) : null;
        return { line, ch: start ? start[0].length : lines[line].length };
    }

    // "10:30am: Charts" for a running entry: its start and the task or event it's under, which
    // (unlike an entry's note) is always there to say what the time is for
    /**
     * @param {string[]} lines
     * @param {string[]} visible
     * @param {number} line
     * @returns {string}
     */
    timerLabel(lines, visible, line) {
        const anchor = this.anchorLine(lines, line);
        return `${this.classify(visible[line]).entry[1]}${anchor === -1 ? "" : ": " + this.itemLabel(visible[anchor])}`;
    }

    // A task or event line as dropdown text: no bullet or checkbox, links shown as their text, a sent
    // line's forward date and a task's ID left out
    /**
     * @param {string} line
     * @returns {string}
     */
    itemLabel(line) {
        return line.trimEnd().replace(TimeReport.BLOCK_ID, "").replace(TimeReport.FORWARD_LINK, "").replace(TimeReport.BULLET, "$3").replace(/^\[.\]\s*/, "")
            .replace(/\[\[[^\]|]*\|([^\]]*)\]\]/g, "$1").replace(/\[\[([^\]]*)\]\]/g, "$1")
            .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
            .replace(/\s+/g, " ").trim();
    }

    // The dropdown when the cursor isn't on a task, for today's daily note: [{ line, label }] with
    // running entries first (picking one stops it), then open tasks and events that have none.
    /**
     * @param {string[]} lines
     * @returns {{ line: number, label: string }[]}
     */
    toggleChoices(lines) {
        return [...this.runningChoices(lines), ...this.taskChoices(lines)];
    }

    // A note's running entries as dropdown items; `day` ("9/14") marks a note other than today's
    /**
     * @param {string[]} lines
     * @param {string} [day]
     * @returns {{ line: number, label: string }[]}
     */
    runningChoices(lines, day = "") {
        const { visible } = this.scan(lines);
        return this.openLines(lines).map((i) => ({ line: i, label: `⏱ Stop ${this.timerLabel(lines, visible, i)}${day ? " · " + day : ""}` }));
    }

    // Open tasks and events with no running entry, top lines only (rule 5, OBS-193): a sub-task's clock is
    // its task's, so a nested line isn't offered. Done [x], cancelled [-] and forwarded [>] items are left
    // out; [<] is an event, so it stays.
    /**
     * @param {string[]} lines
     * @returns {{ line: number, label: string }[]}
     */
    taskChoices(lines) {
        const { visible, hidden, blocks } = this.scan(lines);
        const all = this.openLines(lines);
        const lineAt = (/** @type {number} */ n) => lines[n];
        // Under an entry, a checkbox is a note about that entry, and time logged under it wouldn't count
        const underEntry = (/** @type {number} */ i) => {
            let w = this.indentWidth(lines[i]);
            for (let k = i - 1; k >= 0 && w > 0; k--) {
                if (!visible[k].trim() || this.indentWidth(lines[k]) >= w) continue;
                if (["entry", "open", "rangeish"].includes(this.classify(visible[k]).kind)) return true;
                w = this.indentWidth(lines[k]);
            }
            return false;
        };
        /** @type {{ line: number, label: string }[]} */
        const items = [];
        for (let i = 0; i < lines.length; i++) {
            if (hidden[i] || blocks.some((b) => i >= b.start && i <= b.end)) continue;
            const box = lines[i].match(/^\s*[-*+]\s+\[(.)\]/);
            if (!box || /[xX>-]/.test(box[1]) || this.nestTop(lineAt, i) !== i || underEntry(i)) continue;
            if (this.ownOpenLines(lines, i, all).length) continue;
            const label = this.itemLabel(visible[i]);
            if (label) items.push({ line: i, label });
        }
        return items;
    }

    // toggleEntry on a note's text, for a note that isn't open in an editor: its result plus
    // `content`, the note with the edit made (in the note's line endings), when there's something to write
    /**
     * @param {string} text
     * @param {number} line
     * @param {string} now
     * @param {number} [daysAgo]
     * @param {boolean} [canStart]
     * @returns {Toggle & { content?: string }}
     */
    toggleText(text, line, now, daysAgo = 0, canStart = true) {
        const lines = this.lines(text);
        const r = this.toggleEntry(lines, line, now, daysAgo, canStart);
        if (!r.action) return r;
        const starts = [0, ...[...text.matchAll(/\n/g)].map((m) => m.index + 1)];
        const offset = (/** @type {Cursor} */ pos) => starts[pos.line] + pos.ch;
        const e = r.edit;
        const [start, end, insert] = /** @type {[number, number, string]} */ (e.from
            ? [offset(e.from), offset(e.to), e.text.replace(/\n/g, text.includes("\r\n") ? "\r\n" : "\n")]
            : [offset({ line: e.line, ch: 0 }), offset({ line: e.line, ch: lines[/** @type {number} */ (e.line)].length }), e.text]);
        let content = text.slice(0, start) + insert + text.slice(end);
        // The status change keeps the task line's length, so it doesn't move the edit above
        if (r.status) {
            const at = offset({ line: r.status.line, ch: 0 });
            content = content.slice(0, at) + r.status.text + content.slice(at + lines[r.status.line].length);
        }
        return { ...r, content };
    }

    // Saved folds after `inserted` goes in as a new line after line `after`: folds below move down,
    // and a fold that runs to that line from a line less indented than the new one (its task, and
    // what that's nested under) takes it in, so a folded task stays folded with its new entry
    /**
     * @param {Fold[]} folds
     * @param {string[]} lines
     * @param {number} after
     * @param {string} inserted
     * @returns {Fold[]}
     */
    foldsAfterInsert(folds, lines, after, inserted) {
        const w = this.indentWidth(inserted);
        return folds.map((f) => {
            if (f.from === 0 && f.to === 0) return f;                                        // collapsed frontmatter
            if (f.from > after) return { from: f.from + 1, to: f.to + 1 };
            if (f.to >= after && this.indentWidth(lines[f.from]) < w) return { from: f.from, to: f.to + 1 };
            return f;
        });
    }

    // ---------------------------------------------------------------- Obsidian

    // The command: always says what happened
    async invoke() {
        await this.refresh({ quiet: false });
    }

    // Rebuilds every report. `quiet` (the startup run) shows a notice only when something needs you.
    /** @param {{ quiet?: boolean }} options */
    async refresh({ quiet }) {
        if (window.timeReportRunning) { if (!quiet) new Notice("The time report is already running"); return; }
        window.timeReportRunning = true;
        // Keep the Schedule and Billing this run began with instead of looking them up on `plainday`
        // part-way through, so the whole run uses the same ones (OBS-41), and the reader of periodic note
        // names the same way (OBS-297)
        this.schedule = plainday.Schedule;
        this.tasks = plainday.TaskIds;
        this.runRead = null;
        this.runRead = this.reader();
        // and the day notes' names it links, the other way round (OBS-298)
        this.runName = null;
        this.runName = this.dayLinks();
        const billing = plainday.Billing;
        const errorLog = plainday.ErrorLog;
        const working = quiet ? null : new Notice("Building the time report…", 0);

        try {
            // Billing reads the invoice notes for the timesheets (OBS-5); without it they'd show every
            // billed entry as unbilled, so nothing is written without it
            if (!billing) {
                console.warn("TimeReport: plainday.Billing isn't registered (Plainday couldn't start it?); nothing written");
                if (!quiet) new Notice("Time report: the Billing script isn't loaded; try again in a moment");
                return;
            }
            const index = this.appIndex();
            // No project or area notes at all means the metadata cache isn't ready; writing now would
            // put every entry under Unassigned
            if (!index.paths().some((p) => this.counts(p, index))) {
                console.warn("TimeReport: no project notes found (vault still indexing?); nothing written");
                if (!quiet) new Notice("Time report: no project notes found yet; try again in a moment");
                return;
            }
            // Nothing is written while a daily note is still in the marks before OBS-208: currentModel
            // says so (oldMarksNotice) and throws
            const { model } = await this.currentModel({ index, schedule: this.schedule, billing });
            const stamp = /** @type {MomentFn} */ (moment)().format("YYYY-MM-DD h:mma");
            // Project and area links by name (tables escape the | themselves)
            const link = (/** @type {string} */ p) => {
                const f = app.vault.getFileByPath(p);
                return this.reportLink(f ? app.metadataCache.fileToLinktext(f, "", true) : this.basename(p), p);
            };
            const /** @type {string[]} */ done = [], /** @type {string[]} */ trouble = [];
            const linkTarget = this.periodLinkTarget(this.periodPlaces());

            const { updated, broken, created: sheetsMade } = await this.writeProjectNotes(model, index, stamp, link, linkTarget);
            if (updated) done.push(`${updated} project note${updated === 1 ? "" : "s"}`);
            if (sheetsMade.length) {
                done.push(`${sheetsMade.length} timesheet note${sheetsMade.length === 1 ? "" : "s"} created`);
                // New notes are news even at startup
                if (quiet) new Notice(`Time report created ${sheetsMade.length} timesheet note${sheetsMade.length === 1 ? "" : "s"}: ${sheetsMade.join(", ")}`);
            }
            // Only the desktop creates missing periodic notes, so two devices never create the same one
            const periods = await this.writePeriodNotes(model, stamp, link, { create: Platform.isDesktop });
            if (periods.created.length) {
                done.push(`${periods.created.length} periodic note${periods.created.length === 1 ? "" : "s"} created`);
                // New notes are news even at startup
                if (quiet) new Notice(`Time report created ${periods.created.length} note${periods.created.length === 1 ? "" : "s"}: ${periods.created.join(", ")}`);
            }
            if (periods.updated) done.push(`${periods.updated} periodic note${periods.updated === 1 ? "" : "s"}`);
            broken.push(...periods.broken);
            trouble.push(...periods.trouble);
            const markers = broken.filter((b) => typeof b === "string"), heldBack = broken.filter((b) => b?.heldBack).map((b) => /** @type {{ heldBack: string }} */ (b).heldBack);
            if (markers.length) trouble.push(`couldn't update ${markers.join(", ")} (check its time:start/end markers, or an unclosed code block or comment)`);
            // A plugin refused the change to the open note (OBS-238); the next run tries again
            if (heldBack.length) trouble.push(`couldn't update ${heldBack.join(", ")}: the open note didn't take the change; click outside its tables and run TimeReport again`);

            // The error log (OBS-218): this run's Problems, one line per kind per note, and a toast
            // for the new ones, at startup too
            if (errorLog) {
                try {
                    errorLog.toast("Time report", await errorLog.write("Time report", errorLog.fromModel(model, link), { create: Platform.isDesktop }));
                } catch (e) {
                    console.error("TimeReport: couldn't update the error log", e);
                    trouble.push(`couldn't update ${errorLog.constructor.PATH} (${e.message})`);
                }
            } else console.warn("TimeReport: plainday.ErrorLog isn't registered (Plainday couldn't start it?); the error log wasn't updated");

            if (trouble.length) new Notice(`Time report: ${trouble.join(" · ")}`, 0);
            else if (!quiet) new Notice(done.length ? `Time report updated: ${done.join(", ")}` : "Time report is already up to date");
        } catch (e) {
            if (!e?.oldMarks) {
                console.error("TimeReport failed", e);
                new Notice("Time report failed — check the console");
            }
        } finally {
            working?.hide();
            this.runRead = null;
            this.runName = null;
            window.timeReportRunning = false;
        }
    }

    // Whether a task's line in `note` ({ path, kind }) is compared with its other lines for its project: one
    // in a periodic note, or a project's or area's own note. A line in a task note, log or plain note is
    // compared with nothing (rule 15), so a subtask's day line can go its own way.
    /**
     * @param {{ path: string, kind?: string }} note
     * @param {ReportIndex} index
     * @returns {boolean}
     */
    comparedNote(note, index) {
        return note.kind !== "other" || (this.counts(note.path, index) && this.basename(this.dirname(note.path)) === this.basename(note.path));
    }

    // The notes the report's checks read (OBS-181, OBS-196): the daily notes the report already read
    // (`daily`, [{ date, path, text }]), every other note holding a task ID, the periodic notes a task
    // line's forward date points at, which the cache may not have read again since a command wrote them,
    // every note whose links in the cache include a ⭕, 🗃️, 🚩, 📝 or ↗, and every note just written or open in
    // an editor (TaskIds.nowFiles). Each is read once, as it is now
    // (textOf: from its editor when it's open in one), as the daily notes are.
    /**
     * @param {DayNote[]} daily
     * @returns {Promise<ReadNote[]>}
     */
    async taskNotes(daily) {
        /** @type {Map<string, ReadNote>} */
        const byPath = new Map(daily.map((n) => [n.path, { path: n.path, kind: "day", date: n.date, text: n.text }]));
        const tasks = plainday?.TaskIds;
        if (!tasks?.allIds) return [...byPath.values()];
        const T = tasks.constructor, read = this.reader();
        // The notes in the system, and Archive, whose Problems are listed too (Brian, 2026-10-28)
        const add = async (/** @type {TFile} */ file) => {
            if (!byPath.has(file.path) && (!tasks.ignored(file) || this.isArchived(file.path))) byPath.set(file.path, { path: file.path, kind: tasks.kindOf(file), text: await this.textOf(file) });
        };
        for (const lines of tasks.allIds().values()) for (const { file } of lines) await add(file);
        // A forward date is only checked on a line outside the periodic notes (TaskIds.check)
        for (const note of [...byPath.values()].filter((n) => n.kind === "other")) {
            for (const line of note.text.split("\n")) {
                const fwd = T.CHECKBOX.test(line) && T.idOf(line) ? T.forwardOf(line, read) : null;
                const to = fwd ? app.metadataCache.getFirstLinkpathDest(fwd.linkpath, note.path) : null;
                if (to && tasks.kindOf(to) !== "other") await add(to);
            }
        }
        const shown = TimeReport.marked().SHOWN;
        for (const file of tasks.ownNotes()) {
            if (app.metadataCache.getFileCache(file)?.links?.some((l) => shown.test(l.displayText ?? ""))) await add(file);
        }
        // The notes the cache may be a moment behind on: one a command just wrote, or one open in an editor
        // (OBS-233: DueDate's `due` in an open task note reaches the cache when Obsidian saves it)
        for (const file of tasks.nowFiles?.() ?? []) await add(file);
        return [...byPath.values()];
    }

    // A daily note's date, for one the report's list doesn't hold: its name read as a day's (reader), not taken
    // from the name as it is; the name itself when it doesn't read as one
    /**
     * @param {string} path
     * @returns {string}
     */
    dailyDate(path) {
        const name = this.basename(path);
        const day = this.reader()(name);
        return day?.unit === "day" ? day.date : name;
    }

    // A task's lines that disagree (OBS-181), as Problems: TaskIds.check over `notes` (taskNotes); then
    // the marks on sub-tasks and the `parent`s that differ from their folders (rule 15); then a ⭕ outside
    // the periodic notes, a subtask's day in another project than its note, and a task's deadlines that
    // differ (OBS-233). A line in a daily note is a Problem on its day; a line in any other note, one on
    // the task's project, or, when the task counts toward none, a Problem on its note that the weekly,
    // monthly and yearly notes list under a day (problemDate).
    // Pure, so the demo's reports (renderReports.mjs) run it too, passing TaskIds as `T`.
    /**
     * @param {Model} model
     * @param {ReportIndex} index
     * @param {ReadNote[]} notes
     * @param {typeof TaskIds} [T]
     * @returns {void}
     */
    addTaskProblems(model, index, notes, T = plainday?.TaskIds?.constructor) {
        if (!T?.check) return;
        /** @type {Map<string, ReadNote>} */
        const byPath = new Map(notes.map((n) => [n.path, n]));
        const violations = T.check(notes, {
            projectOf: (note, i, lines) => this.lineProject(note, i, lines, index, false),
            compared: (note) => this.comparedNote(note, index),
            resolve: (linkpath, from) => index.linkDest(linkpath.split("#")[0], from),
            ownNote: (text, from) => this.ownNote(this.lineLinks(this.classify(text).body), from, index),
            read: this.reader(),
        });
        // Where a Problem on line `l` of its note goes. `group` names a Problem about a whole task, which a
        // report says once (problemLines). The report's own checks (`own`, OBS-233) keep to the periods of
        // the line: one in a week's, month's or year's note is that period's, linking the note, and one in
        // any other note is its project's alone, not every period's with time on the project
        /** @type {(l: { path: string, line: number, text: string }, fields: { kind: string, rule?: string, message: string, group?: string, own?: boolean, lead?: string, title?: string, about?: string }, projects: string[]) => void} */
        const place = (l, fields, projects) => {
            const note = byPath.get(l.path);
            const { kind, rule, message, group, own = false, lead, title, about } = fields;
            // `lead` opens the report's line, and `title` is quoted in place of the whole line (check 3);
            // `about` is the note the error log links instead of the line's
            const shared = { line: l.line + 1, path: l.path, kind, ...(rule ? { rule } : {}), ...(group ? { group } : {}), ...(lead ? { lead, title } : {}), ...(about ? { about } : {}) };
            if (note.kind === "day") {
                model.problems.push({ date: note.date ?? this.dailyDate(l.path), ...shared, message, text: l.text, projects });
            } else if (own && note.kind !== "other") {
                // `unit`: a month's note's line is the month's and the year's, never a week's (inScope)
                model.problems.push({ date: this.noteDate(note, note.kind), note: l.path, unit: note.kind, ...shared, message, text: l.text, projects });
            } else if (own && projects.length) {
                for (const project of projects) model.projectProblems.push({ project, only: "project", ...shared, said: message, message: `has a task line in [[${this.basename(l.path)}]] (line ${l.line + 1}) that ${message}` });
            } else if (projects.length) {
                for (const project of projects) model.projectProblems.push({ project, ...shared, said: message, message: `has a task line in [[${this.basename(l.path)}]] (line ${l.line + 1}) that ${message}` });
            } else {
                // On no day and no project: the periodic notes list it under a day, linking the note it's in
                model.problems.push({ date: this.problemDate(note, l, byPath, index, T), note: l.path, ...shared, message, text: l.text, projects });
            }
        };
        for (const v of violations) {
            const first = v.lines.find((l) => byPath.get(l.path)?.kind !== "other") ?? v.lines[0];
            const firstNote = byPath.get(first.path);
            const taskProject = this.lineProject(firstNote, first.line, firstNote.text.split("\n"), index, false);
            // A project disagreement changes what's billed, so it shows on every project the task's lines
            // count toward; any other rule, on the task's own project
            const projects = v.rule === "project" ? [...new Set(v.detail.projects.filter(Boolean))] : taskProject ? [taskProject] : [];
            for (const l of v.lines) place(l, { kind: "task", rule: v.rule, message: this.taskProblemText(v, l, index) }, projects);
        }
        for (const l of this.subTaskProblems(notes, T)) {
            const note = byPath.get(l.path);
            const project = this.lineProject(note, l.line, this.shown(note), index, false);
            place(l, { kind: "subtask", message: l.message }, project ? [project] : []);
        }
        for (const l of this.strayMarkProblems(notes, index)) {
            const project = this.projectOfNote(l.path, index);
            place(l, { kind: "task", rule: "stray", message: this.strayMarkText(l, project, index), own: true }, project ? [project] : []);
        }
        // Moving the project back fixes every line, so the error log links the project (OBS-344)
        for (const l of this.outsideProblems(notes, index)) {
            const note = byPath.get(l.path);
            const project = this.lineProject(note, l.line, this.shown(note), index, false);
            place(l, { kind: "task", rule: "outside", message: this.outsideText(l), own: true, about: l.target }, project ? [project] : []);
        }
        for (const l of this.dayLabelProblems(notes, T)) {
            const note = byPath.get(l.path);
            const project = this.lineProject(note, l.line, this.shown(note), index, false);
            place(l, { kind: "task", rule: "dayLabel", message: this.dayLabelText(l), own: true }, project ? [project] : []);
        }
        // About where the day's time counts, so on both projects, as for two projects
        for (const l of this.subtaskProjectProblems(notes, index, T)) {
            place(l, { kind: "task", rule: "subtaskProject", message: this.subtaskProjectText(l, index), own: true, lead: "Project disagreement on", title: this.taskText(this.classify(l.text).body) }, [...new Set([l.noteProject, l.lineProject].filter(Boolean))]);
        }
        // Its task's time counts where its task says either way, so nothing billed changes: not in Fix first?
        for (const l of this.nestedNoteProblems(notes, index, T)) {
            place(l, { kind: "task", rule: "nestedNote", message: this.nestedNoteText(l, index), own: true, lead: "Project disagreement on", title: this.taskText(this.classify(l.text).body) }, [...new Set([l.taskProject, l.noteProject].filter(Boolean))]);
        }
        for (const t of this.deadlineProblems(notes, index, T)) {
            const message = this.deadlineText(t);
            for (const l of t.at) place(l, { kind: "task", rule: "deadline", message, group: t.key, own: true }, t.projects);
        }
        model.projectProblems.push(...this.parentProblems(index), ...this.folderNameProblems(index));
        // In the order build sorts the rest
        model.problems.sort((a, b) => a.date.localeCompare(b.date) || a.line - b.line);
    }

    // The day a task Problem on line `l` of `note`, a note that isn't a daily note, is listed under: a
    // week's, month's or year's first day; for any other note, the day its forward date points at (a week's, month's
    // or year's first), else today
    /**
     * @param {ReadNote} note
     * @param {{ path: string, text: string }} l
     * @param {Map<string, ReadNote>} byPath
     * @param {ReportIndex} index
     * @param {typeof TaskIds} T
     * @returns {string}
     */
    problemDate(note, l, byPath, index, T) {
        if (note.kind !== "other") return this.noteDate(note, note.kind);
        const fwd = T.forwardOf(l.text, this.reader());
        const to = fwd ? index.linkDest(fwd.linkpath, l.path) : null;
        const target = to ? byPath.get(to) : null;
        const date = !to ? null : target?.kind === "day" ? target.date ?? this.dailyDate(to)
            : target && target.kind !== "other" ? this.periodStart(to, target.kind) : this.dailyDate(to);
        return date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : this.today();
    }

    // The first day (YYYY-MM-DD) of a week, month or year note (`unit`), by the report's own names
    // (2026w38, 2026-09, 2026), else read with the vault's formats where DatePrompt and moment are
    // loaded; null when it can't be read
    /**
     * @param {string} path
     * @param {string} unit
     * @returns {string | null}
     */
    periodStart(path, unit) {
        return this.periodStartOf(unit, this.basename(path));
    }

    // Today, YYYY-MM-DD, by moment where it's loaded
    /** @returns {string} */
    today() {
        return moment ? /** @type {MomentFn} */ (moment)().format("YYYY-MM-DD") : new Date().toISOString().slice(0, 10);
    }

    // What a Problem says about line `l` of a task check's result `v`
    /**
     * @param {TaskProblem} v
     * @param {CheckedLine} l
     * @param {ReportIndex} index
     * @returns {string}
     */
    taskProblemText(v, l, index) {
        // A daily note's line shows its day, read by the note's name (OBS-298)
        const read = this.reader();
        const name = (/** @type {string} */ p) => { const day = read(this.basename(p)); return day?.unit === "day" ? this.shortDate(day.date) : this.basename(p); };
        const ref = (/** @type {{ path: string, line: number }} */ o) => `[[${this.basename(o.path)}|${name(o.path)}]] line ${o.line + 1}`;
        const others = v.lines.filter((o) => o !== l).map(ref).join(", ");
        switch (v.rule) {
            // One fix (Brian, OBS-233's test round): AddProjectLink on a line, which gives the whole task the project
            // picked. Where no command works, the one step by hand: a line in Archive keeps its folder's project, so
            // the task, which went on without it, takes its ID off it; when every project the lines name is
            // finished, none is in AddProjectLink's menu
            case "project": {
                const archived = (/** @type {CheckedLine} */ o) => this.isArchived(o.path);
                const kept = [...new Set(v.lines.filter(archived).map((o) => `[[${this.basename(o.path)}]]`))].join(" and ");
                const projects = v.detail.projects ?? [];
                const live = new Set(v.lines.flatMap((o, i) => (archived(o) ? [] : [projects[i]])));
                const head = `is the same task as ${others}, and they don't name the same project`;
                const named = projects.filter(Boolean);
                if (named.length && named.every((p) => this.isFinishedProject(p, index))) return `${head}: give its lines the task's one project by hand, since a finished project isn't in AddProjectLink's menu`;
                const run = `run AddProjectLink on one of its lines${kept ? ` outside ${this.archiveWords()}` : ""} and pick the task's one project`;
                if (!kept) return `${head}: ${run}`;
                const old = `take the ID off its line in ${kept} by hand, since no command changes a note in ${this.archiveWords()}`;
                return `${head}: ${live.size > 1 ? `${run}, then ${old}` : old}`;
            }
            case "open": {
                // A sent line a click turned into [ ] keeps its ID: taking it off would lose the task's link
                const clicked = v.lines[v.detail.clicked ?? -1];
                if (!clicked) return `is open, and so is the same task at ${others}; a line copied by hand keeps its ID (^${v.id}): take it off the copy`;
                const fix = "set it back to `[>]`, or Schedule it, which moves the task and puts the `[>]` back";
                return l === clicked ? `is a sent line a click turned from \`[>]\` into \`[ ]\`, so its task is open here and at ${others}; ${fix}`
                    : `is open, and so is the same task at ${others}; ${ref(clicked)} is a sent line a click turned from \`[>]\` into \`[ ]\`: ${fix}`;
            }
            case "finished": return v.detail.open ? `is part of a task that's both done and open (${others})` : `is done, and the same task is done at ${others} too`;
            case "forward": {
                const on = v.detail.missing ? "has no forward date" : `has its forward date on ${v.detail.to ? name(v.detail.to) : "a note that isn't there"}`;
                // The source line, then the line where the task is
                return l === v.lines[0] ? `${on}, but the task is at ${others || "no open line"}` : `is where its task is, but the task's line at ${others} ${on}`;
            }
            case "twice": return `has the ID ^${v.id}, which another line in this note has too (${others})`;
            case "notes": return `is also at ${others}, with the same ID (^${v.id}). A task lives in one note, apart from the periodic notes. Delete the line that's in the wrong place, or, if they're really two tasks, take the ID off one`;
            case "ownNotes": return `is the same task as ${others}, and they link different notes with ${TimeReport.marked().mark}; take one ${TimeReport.marked().mark} off`;
            default: return `has text after its ID ^${v.id}, so Obsidian no longer reads it; move the text before the ID`;
        }
    }

    // The model as a report run sees it now: every daily note read, entries that haven't ended left
    // out, and the invoice notes attached (OBS-5). The Invoice command builds on the same one, so an
    // invoice and the report never disagree about an entry. A caller that captured Schedule and Billing
    // when it started (refresh, OBS-41) passes them in.
    /**
     * @param {{ index?: ReportIndex, schedule?: Schedule, billing?: Billing }} [options]
     * @returns {Promise<{ model: Model, index: ReportIndex }>}
     */
    async currentModel({ index = this.appIndex(), schedule = plainday.Schedule, billing = plainday.Billing } = {}) {
        // A command's model (Invoice) is a run of its own: it reads names with one reader too, and names days
        // with one namer
        const own = !this.runRead;
        if (own) {
            this.runRead = this.reader();
            this.runName = this.dayLinks();
        }
        try {
            const clock = /** @type {MomentFn} */ (moment)();
            const daily = await this.readDailyNotes(schedule);
            if (this.oldMarksNotice(daily)) throw Object.assign(new Error("TimeReport: daily notes still in the marks before OBS-208"), { oldMarks: true });
            const checked = await this.taskNotes(daily);
            const model = this.build(daily, index, { now: { date: clock.format("YYYY-MM-DD"), minutes: clock.hours() * 60 + clock.minutes() }, checked });
            this.attachBilling(model, await this.readInvoices(billing), index, billing);
            this.addTaskProblems(model, index, checked);
            return { model, index };
        } finally {
            if (own) {
                this.runRead = null;
                this.runName = null;
            }
        }
    }

    // Every invoice note in Plainday's folders (OBS-344), Archive included: an archived project's invoices
    // still say what's been billed. An invoice is tagged `invoice` in its frontmatter, as the Invoice
    // command writes it; an inline #invoice (a daily note mentioning one) doesn't make a note one. One
    // anywhere else isn't read, so its entries read as unbilled.
    // [{ path, props, text }]
    /**
     * @param {Billing} [billing]
     * @returns {Promise<InvoiceNote[]>}
     */
    async readInvoices(billing = plainday.Billing) {
        // A note where invoices are filed (an invoices/ folder, or the invoice folder in Settings → Plainday) that still
        // has its Billed entries counts too, flagged, so an invoice whose tag or frontmatter got lost
        // can't let its entries be billed again
        const folder = this.invoiceFolder(billing);
        /** @type {InvoiceNote[]} */
        const out = [];
        for (const f of this.ownNotes()) {
            const cache = app.metadataCache.getFileCache(f);
            const tagged = !!cache?.frontmatter && this.tagsOf({ frontmatter: cache.frontmatter }).includes("invoice");
            if (!tagged && !billing.inInvoiceFolder(f.path, folder)) continue;
            // Its properties come from the same text as its Billed entries: the metadata cache can lag
            // a status just changed (Mark paid, then the refresh it runs)
            const text = await this.textOf(f);
            if (!tagged && !billing.hasBilled(text)) continue;
            const info = getFrontMatterInfo(text);
            let /** @type {Record<string, unknown>} */ props = cache?.frontmatter ?? {}, error = null;
            try { if (info.exists) props = /** @type {(yaml: string) => Record<string, unknown> | null} */ (parseYaml)(info.frontmatter) ?? {}; } catch (e) { error = /** @type {Error} */ (e).message; }
            out.push({ path: f.path, props, text, tagged: tagged && !error, error });
        }
        return out;
    }

    // The invoice folder in Settings → Plainday (OBS-112, OBS-281), or "" before one is chosen
    /**
     * @param {Billing} billing
     * @returns {string}
     */
    invoiceFolder(billing) {
        return billing.folderOf(plainday?.Settings?.get().invoices.folder ?? null, this.systemFolders().archive).folder;
    }

    // A note's tags from its cache, frontmatter and inline, lowercased, without the #
    /**
     * @param {Pick<CachedMetadata, "frontmatter" | "tags">} cache
     * @returns {string[]}
     */
    tagsOf(cache) {
        const raw = /** @type {unknown} */ (cache.frontmatter?.tags ?? cache.frontmatter?.tag ?? []);
        return (Array.isArray(raw) ? raw : String(raw).split(/[,\s]+/))
            .filter(Boolean)
            .map((t) => String(t).replace(/^#/, ""))
            .concat((cache.tags ?? []).map((t) => t.tag.slice(1)))
            .map((t) => t.toLowerCase());
    }

    // Where the weekly, monthly and yearly notes go: { week, month, year }, each { folder, dateFolders },
    // the fixed folder and the folders by date under it ("" for none, OBS-310), as Schedule.folderFor
    // joins them. With Notebook Navigator's calendar as the source, its periodic notes folder and the
    // folder part of its pattern ("[weeks]/gggg[w]ww" → "Reference/Planner/weeks"; "gggg/[W]ww" → the
    // folders "gggg"); otherwise the same from a pattern set in Settings → Plainday → Folders (OBS-283,
    // OBS-349: "[Journal]/gggg/gggg[w]ww" → "Journal" and the folders "gggg"), else weeks,
    // months and years beside the daily notes folder, which blank means (`asBefore`, which the panel
    // shows). JumpToDate calls it outside a report run too, before `this.schedule` is set.
    /**
     * @param {{ asBefore?: boolean }} [options]
     * @returns {{ week: PeriodPlace, month: PeriodPlace, year: PeriodPlace }}
     */
    periodPlaces({ asBefore = false } = {}) {
        const settings = asBefore ? null : plainday?.Settings;
        const navigator = settings?.periodicSource?.() === "notebook-navigator";
        const set = navigator ? null : settings?.get?.()?.folders;
        // Beside the daily notes folder, which is where the Planner's folders sit: the name a blank
        // setting means, and what the panel shows as its placeholder
        const daily = (this.schedule ?? plainday.Schedule).dailyOpts().folder;
        const planner = daily.includes("/") ? daily.slice(0, daily.lastIndexOf("/")) : "";
        const beside = (/** @type {string} */ fallback) => `${planner ? `${planner}/` : ""}${fallback}`;
        /** @param {"week" | "month" | "year"} unit @param {string} fallback @returns {{ folder: string, dateFolders: string }} */
        const placeOf = (unit, fallback) => {
            const nn = navigator ? settings.navigatorNote(unit) : null;
            if (nn) return { folder: nn.folder, dateFolders: nn.dateFolders };
            const own = set?.[unit] ? settings.constructor?.splitPattern?.(set[unit]) ?? { folder: set[unit], dateFolders: "" } : null;
            if (own) return { folder: own.folder, dateFolders: own.dateFolders };
            return { folder: beside(fallback), dateFolders: "" };
        };
        return { week: placeOf("week", "weeks"), month: placeOf("month", "months"), year: placeOf("year", "years") };
    }

    // The fixed folder of each: { week, month, year }, as periodPlaces says
    /**
     * @param {{ asBefore?: boolean }} [options]
     * @returns {{ week: string, month: string, year: string }}
     */
    periodFolders({ asBefore = false } = {}) {
        const p = this.periodPlaces({ asBefore });
        return { week: p.week.folder, month: p.month.folder, year: p.year.folder };
    }

    // Where the note named `key` of `unit` goes, by `places` (periodPlaces): its folders by date read
    // from the period's first day, as PeriodicNotes.where files it; null when `key` isn't such a name
    /**
     * @param {Record<string, PeriodPlace>} places
     * @param {string} unit
     * @param {string} key
     * @returns {string | null}
     */
    periodPath(places, unit, key) {
        const start = this.periodStartOf(unit, key);
        if (!start) return null;
        const place = places[unit];
        const folder = place.dateFolders ? [place.folder, /** @type {MomentFn} */ (moment)(start, "YYYY-MM-DD", true).locale(this.calendar().rules?.locale ?? moment.locale()).format(place.dateFolders)].filter(Boolean).join("/") : place.folder;
        return `${folder ? `${folder}/` : ""}${key}.md`;
    }

    // Link text for a weekly or monthly note, as noteLinktext gives it: with Obsidian's default link format,
    // just its name ("2026w37", "2026-05"), unless another note in the vault has that name, then its full
    // path so the link can't land on the wrong note. A link to a note that doesn't exist yet creates it when
    // clicked (its template moves it into its folder).
    /**
     * @param {Record<string, PeriodPlace>} places
     * @returns {LinkTarget}
     */
    periodLinkTarget(places) {
        return (unit, key) => this.noteLinktext(this.periodPath(places, unit, key) ?? `${places[unit].folder ? `${places[unit].folder}/` : ""}${key}.md`, key);
    }

    // Refreshes the report in the weekly, monthly and yearly notes: every period with entries, plus any
    // periodic note that already has a block. With `create`, a missing note is created from its
    // template first, unless this device created it before (you deleted it: it stays deleted).
    // Returns { updated (existing notes rewritten), created: [names], broken: [names], trouble: [messages] }.
    /**
     * @param {Model} model
     * @param {string} stamp
     * @param {NoteLink} link
     * @param {{ create: boolean }} options
     * @returns {Promise<{ updated: number, created: string[], broken: BrokenNote[], trouble: string[] }>}
     */
    async writePeriodNotes(model, stamp, link, { create }) {
        const places = this.periodPlaces();
        const linkTarget = this.periodLinkTarget(places);
        /** @type {(unit: "week" | "month" | "year", key: string) => PeriodScope} */
        const scopeOf = (unit, key) => ({ kind: "period", unit, key, linkTarget });
        const wanted = this.periodsWithEntries(model);
        const remembered = new Set(/** @type {string[] | null} */ (app.loadLocalStorage(TimeReport.CREATED_KEY)) ?? []);
        let updated = 0;
        const /** @type {string[]} */ created = [], /** @type {BrokenNote[]} */ broken = [], /** @type {string[]} */ trouble = [];
        let canCreate = create;

        for (const unit of /** @type {const} */ (["week", "month", "year"])) {
            const keys = new Set(wanted[unit]), place = places[unit];
            // A note counts where its own name puts it (OBS-310); a note outside the folder isn't read
            for (const f of this.ownNotes()) {
                const parent = !f.parent || f.parent.path === "/" ? "" : f.parent.path;
                const near = place.dateFolders ? !place.folder || parent.startsWith(`${place.folder}/`) : parent === place.folder;
                if (near && this.periodPath(places, unit, f.basename) === f.path && this.hasBlock(await this.textOf(f))) keys.add(f.basename);
            }
            for (const key of this.byStart(unit, keys)) {
                const path = this.periodPath(places, unit, key);
                if (!path) continue;
                let file = app.vault.getFileByPath(path);
                let isNew = false;
                try {
                    if (!file) {
                        if (!canCreate || remembered.has(path)) continue;
                        const made = await this.createPeriodNote(path, unit, key, this.render(model, scopeOf(unit, key), stamp, link));
                        if (made.error) {
                            trouble.push(made.error);
                            canCreate = false;      // whatever went wrong would go wrong for the rest too
                            continue;
                        }
                        file = made.file;
                        isNew = true;
                        created.push(key);
                        remembered.add(path);
                        app.saveLocalStorage(TimeReport.CREATED_KEY, [...remembered]);
                    }
                    const block = this.render(model, scopeOf(unit, key), stamp, link);
                    const r = await this.writeBlock(file, block, { onlyIfChanged: true });
                    if (r.error) broken.push(r.heldBack ? { heldBack: file.basename } : file.basename);
                    else if (r.wrote && !isNew) updated++;
                } catch (e) {
                    console.error(`TimeReport: couldn't update ${path}`, e);
                    broken.push(key);
                }
            }
        }
        return { updated, created, broken, trouble };
    }

    // Makes the note as every periodic note is made (PeriodicNotes.ensure: its alias, then its template),
    // then puts the report below whatever it holds, under its heading. Returns { file } or { error }.
    /**
     * @param {string} path
     * @param {"week" | "month" | "year"} unit
     * @param {string} key
     * @param {string} block
     * @returns {Promise<{ file: TFile, error?: undefined } | { error: string, file?: undefined }>}
     */
    async createPeriodNote(path, unit, key, block) {
        const folder = path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "the top of the vault";
        const notes = plainday?.PeriodicNotes;
        const start = this.periodStartOf(unit, key);
        if (!notes || !start) return { error: `no more periodic notes created: ${key} couldn't be made` };
        const file = await notes.ensure(unit, start);
        if (file.path !== path) return { error: `no more periodic notes created: ${key}'s template moved it out of ${folder}` };
        await app.vault.process(file, (text) => `${text}${text && !text.endsWith("\n") ? "\n" : ""}${text.trim() ? "\n" : ""}${TimeReport.HEADING}\n\n${block}\n`);
        return { file };
    }

    /** @returns {ReportIndex} */
    appIndex() {
        const cacheOf = (/** @type {string} */ path) => {
            const f = app.vault.getFileByPath(path);
            return f ? app.metadataCache.getFileCache(f) : null;
        };
        const tagged = (/** @type {string} */ path, /** @type {string} */ tag) => {
            const c = cacheOf(path);
            return !!c && this.tagsOf(c).includes(tag);
        };
        // What a note is, kept for this index's life, since the report asks about every line. Schedule's
        // own test, with what it reads off `plainday` taken now, as a run keeps its Schedule (OBS-41): a
        // note that couldn't be told would otherwise fail the run, and read as "other" its time is lost
        const schedule = this.schedule ?? plainday.Schedule, tasks = plainday.TaskIds;
        const rules = plainday.DatePrompt?.weekRules?.(), places = schedule ? this.periodPlaces() : undefined;
        // Plainday's notes (TaskIds.ownNotes), walked once, when first asked, for this index's life; without
        // TaskIds every note counts, as inSystem has it
        /** @type {Set<string> | null} */
        let ownPaths = null;
        const billing = plainday.Billing;
        const ownNotes = () => tasks.ownNotes({ schedule, billing, places, rules });
        const own = (/** @type {string} */ path) => !tasks || (ownPaths ??= new Set(ownNotes().map((f) => f.path))).has(path);
        /** @type {Map<string, string>} */
        const kinds = new Map();
        const kind = (/** @type {string} */ path) => {
            if (!kinds.has(path)) {
                const f = app.vault.getFileByPath(path);
                kinds.set(path, !f ? "other" : schedule.isDailyNote(f) ? "day" : schedule.periodOf(f, rules, places) ?? "other");
            }
            return kinds.get(path);
        };
        return {
            exists: (path) => !!app.vault.getFileByPath(path),
            // Exact #project or #area, in frontmatter or inline (same rule as pickParent and SyncArea), in
            // Plainday's folders (OBS-344)
            isProject: (path) => tagged(path, "project") && own(path),
            isArea: (path) => tagged(path, "area") && own(path),
            isInvoice: (path) => tagged(path, "invoice") && own(path),
            isTimesheet: (path) => tagged(path, "timesheet") && own(path),
            isTaskNote: (path) => tagged(path, "task"),
            isLog: (path) => this.inLogsFolder(path) || tagged(path, "log"),
            kind,
            // TaskIds.inSystem's test, through the `kind` above, so it uses the Schedule this run began with
            inSystem: (path) => !tasks || kind(path) !== "other" || tasks.inWorkFolders(path),
            inInbox: (path) => !!tasks && this.inFolder(path, this.systemFolders().inbox),
            outside: (path) => (tagged(path, "project") || tagged(path, "area")) && !own(path),
            paths: () => (tasks ? ownNotes().map((f) => f.path) : []),
            parentLink: (path) => this.parentValue(cacheOf(path)?.frontmatter ?? {}),
            props: (path) => cacheOf(path)?.frontmatter ?? {},
            linkDest: (linktext, fromPath) => app.metadataCache.getFirstLinkpathDest(linktext, fromPath)?.path ?? null,
        };
    }

    // Plainday's notes, the only ones the report reads (TaskIds.ownNotes, OBS-344)
    /** @returns {TFile[]} */
    ownNotes() {
        return (this.tasks ?? plainday.TaskIds)?.ownNotes({ schedule: this.schedule ?? plainday.Schedule }) ?? [];
    }

    // An open note's editor can be ahead of the file on disk (Obsidian saves a moment after typing)
    /**
     * @param {TFile} file
     * @returns {string | Promise<string>}
     */
    textOf(file) {
        const view = app.workspace.getLeavesOfType("markdown").map((l) => /** @type {SomeView} */ (l.view)).find((v) => v?.file === file && v.editor);
        return view ? view.editor.getValue() : app.vault.cachedRead(file);
    }

    // A line the one-time conversion reads (TaskIds.linkBackPass): a list line, or a meeting line in the
    // form days used before August 2025
    /** @param {string} line */
    convertible(line) {
        return /^\s*[-*+] /.test(line) || this.eventKind(line) === "meeting";
    }

    // How many lines of `daily` ([{ text }]) the one-time conversion would change (TaskIds.linkBackPass):
    // a convertible line whose run ends in a 🗒️ or 🔗 link, the marks before OBS-208
    /**
     * @param {{ text: string }[]} daily
     * @returns {number}
     */
    oldMarkLines(daily) {
        const T = plainday?.TaskIds?.constructor;
        const read = this.reader();
        const old = (/** @type {string} */ l) => (T?.oldMarks ? T.oldMarks(l, read).length > 0 : /\|\s*(?:🗒|🔗)\uFE0F?\s*\]\]\s*(?:\^[\w-]+\s*)?$/u.test(l));
        let n = 0;
        for (const d of daily) {
            if (!/🗒|🔗/u.test(d.text)) continue;
            for (const l of d.text.split("\n")) if (this.convertible(l) && old(l)) n++;
        }
        return n;
    }

    // How many lines in all the daily notes, timed or not, the one-time conversion would still change:
    // the calendar sync and the Log template wait while there are any (OBS-208). `pause`, run before each
    // note, lets the app do other work meanwhile: the calendar sync looks while you use it (OBS-276).
    /**
     * @param {Schedule} [schedule]
     * @param {() => Promise<void>} [pause]
     * @returns {Promise<number>}
     */
    async oldMarksLeft(schedule = plainday.Schedule, pause = async () => {}) {
        let n = 0;
        for (const f of this.ownNotes()) {
            await pause();
            if (!schedule.isDailyNote(f)) continue;
            const text = await this.textOf(f);
            if (/🗒|🔗/u.test(text)) n += this.oldMarkLines([{ text }]);
        }
        return n;
    }

    // Until the one-time conversion has run, a line with a 🗒️ reads wrong: the dead link hides the ⭕
    // before it, so its time would count toward nothing. A run that would write a report or an invoice
    // stops instead, with a notice that stays: true when it did.
    /**
     * @param {{ text: string }[]} daily
     * @returns {boolean}
     */
    oldMarksNotice(daily) {
        const n = this.oldMarkLines(daily);
        if (!n) return false;
        console.warn(`TimeReport: ${n} line(s) still end in 🗒️ or 🔗; nothing written until TaskIds.linkBackPass runs`);
        new Notice(`${n} line${n === 1 ? " in the daily notes still ends" : "s in the daily notes still end"} in a 🗒️ or 🔗 link, so the time report, invoices and the calendar sync wait for the one-time conversion: see the manual's Links at the end of a line.`, 0);
        return true;
    }

    /**
     * @param {Schedule} [schedule]
     * @returns {Promise<DayNote[]>}
     */
    async readDailyNotes(schedule = this.schedule) {
        const { format } = schedule.dailyOpts();
        /** @type {DayNote[]} */
        const notes = [];
        for (const f of this.ownNotes()) {
            if (!schedule.isDailyNote(f)) continue;
            const text = await this.textOf(f);
            if (!/\d[:.]\d\d|\d\s*[ap]\.?m/i.test(text)) continue;
            notes.push({ date: /** @type {MomentFn} */ (moment)(f.basename, format, true).format("YYYY-MM-DD"), path: f.path, text });
        }
        return notes;
    }

    // Refreshes the block in every project or area note that has entries or already has a block.
    // Returns { updated: how many were rewritten, broken: names of notes with broken markers }.
    // A link for a table cell: the `|` before its alias escaped, so it doesn't end the cell (one
    // escaped already is written again as it was)
    /**
     * @param {string} text
     * @returns {string}
     */
    cell(text) {
        return String(text).replace(/\[\[[^\]]*\]\]/g, (l) => l.replace(/\\?\|/g, "\\|"));
    }

    // The project notes a report goes to: every project or area with time, counted or not, its parents, and
    // any project a project-level problem is about (a conflict can name a project with no time of its own)
    /**
     * @param {Model} model
     * @returns {Set<string>}
     */
    projectTargets(model) {
        /** @type {Set<string>} */
        const targets = new Set();
        for (const p of [...[...model.entries, ...(model.disputed ?? [])].map((e) => e.project), ...model.projectProblems.map((x) => x.project)]) {
            const seen = new Set();
            for (let up = p; up && !seen.has(up); up = model.parent.get(up)) { seen.add(up); targets.add(up); }
        }
        return targets;
    }

    /**
     * @param {Model} model
     * @param {ReportIndex} index
     * @param {string} stamp
     * @param {NoteLink} link
     * @param {LinkTarget} linkTarget
     * @returns {Promise<{ updated: number, broken: BrokenNote[], created: string[] }>}
     */
    async writeProjectNotes(model, index, stamp, link, linkTarget) {
        const targets = this.projectTargets(model);
        for (const f of this.ownNotes()) {
            if (!targets.has(f.path) && this.counts(f.path, index) && this.hasBlock(await this.textOf(f))) targets.add(f.path);
        }
        let updated = 0;
        /** @type {BrokenNote[]} */
        const broken = [];
        const sheets = this.timesheetNotes(index);
        const remembered = new Set(/** @type {string[] | null} */ (app.loadLocalStorage(TimeReport.CREATED_KEY)) ?? []);
        /** @type {string[]} */
        const created = [];
        for (const path of targets) {
            const file = app.vault.getFileByPath(path);
            if (!file) continue;
            // An area's timesheet made before OBS-131 is left as it was, and no longer linked
            const sheet = this.takesTimesheet(path, index, model) ? await this.writeTimesheet(model, path, sheets, remembered, stamp, link, broken, created) : null;
            try {
                const block = this.render(model, { kind: "project", path, linkTarget, sheet, area: this.isAreaOnly(path, index) }, stamp, link);
                const r = await this.writeBlock(file, block, { onlyIfChanged: true });
                if (r.error) broken.push(r.heldBack ? { heldBack: file.basename } : file.basename);
                else if (r.wrote) updated++;
            } catch (e) {
                console.error(`TimeReport: couldn't update ${path}`, e);
                broken.push(file.basename);
            }
        }
        return { updated, broken, created };
    }

    // Every timesheet note (tagged `timesheet`) in Plainday's folders, by the project its `parent` links:
    // Map(project → path). Found this way, a timesheet stays its project's when either is renamed.
    /**
     * @param {ReportIndex} index
     * @returns {Map<string, string>}
     */
    timesheetNotes(index) {
        /** @type {Map<string, string>} */
        const out = new Map();
        for (const f of this.ownNotes()) {
            const fm = app.metadataCache.getFileCache(f)?.frontmatter;
            if (!fm || !this.tagsOf({ frontmatter: fm }).includes("timesheet")) continue;
            const target = String(index.parentLink(f.path) ?? "").match(/\[\[([^\]|#]+)/)?.[1]?.trim();
            const project = target ? index.linkDest(target, f.path) : null;
            if (project && !out.has(project)) out.set(project, f.path);
        }
        return out;
    }

    // Writes a project's timesheet note (OBS-5): refreshed where it exists, and made on the desktop
    // when the project has entries and none yet (unless this device made one before: you deleted it,
    // so it stays deleted). Returns the link text for the project note to link it, or null.
    // A note of yours that happens to have the timesheet's name, and isn't tagged `timesheet`, is left
    // alone. `created` collects the names of notes made, for the notice.
    /**
     * @param {Model} model
     * @param {string} project
     * @param {Map<string, string>} sheets
     * @param {Set<string>} remembered
     * @param {string} stamp
     * @param {NoteLink} link
     * @param {BrokenNote[]} broken
     * @param {string[]} created
     * @returns {Promise<string | null>}
     */
    async writeTimesheet(model, project, sheets, remembered, stamp, link, broken, created) {
        const tagged = sheets.get(project);
        const path = tagged ?? this.sheetPath(project);
        let file = app.vault.getFileByPath(path);
        try {
            const block = this.render(model, { kind: "timesheet", path: project }, stamp, link);
            if (file && !tagged) {
                console.warn(`TimeReport: ${path} isn't tagged timesheet, so it's left alone and ${this.basename(project)} gets no timesheet`);
                return null;
            }
            if (!file) {
                if (!Platform.isDesktop || remembered.has(path) || !this.sheetHasEntries(model, project)) return null;
                const projectFile = app.vault.getFileByPath(project);
                const alias = /** @type {string[]} */ ([]).concat(/** @type {string | string[]} */ (app.metadataCache.getFileCache(projectFile)?.frontmatter?.aliases) ?? [])[0] || projectFile.basename;
                file = await app.vault.create(path, this.sheetNote(/** @type {MomentFn} */ (moment)().format("YYYYMMDDHHmmssSS"), `[[${projectFile.basename}|${alias}]]`, block));
                remembered.add(path);
                app.saveLocalStorage(TimeReport.CREATED_KEY, [...remembered]);
                created.push(file.basename);
            } else {
                const r = await this.writeBlock(file, block, { onlyIfChanged: true, heading: false });
                if (r.error) broken.push(r.heldBack ? { heldBack: file.basename } : file.basename);
            }
            return app.metadataCache.fileToLinktext(file, project, true);
        } catch (e) {
            console.error(`TimeReport: couldn't write ${path}`, e);
            broken.push(this.basename(path));
            return file ? app.metadataCache.fileToLinktext(file, project, true) : null;
        }
    }

    // Makes `edits` ({ start, end, text }, in order, each placed in the text the ones before it leave) to a
    // note open in `editor`. False when the editor doesn't take one, so the caller can say so rather than
    // count the note as written. A plugin can refuse a change: Selectable Tables drops any change to a table
    // while one of its cells is selected (OBS-238). The selection is left alone; clicking outside the table
    // and running the command again gets the change in.
    /**
     * @param {Editor} editor
     * @param {TextEdit[]} edits
     * @returns {boolean}
     */
    applyInEditor(editor, edits) {
        for (const edit of edits) {
            const was = editor.getValue();
            if (was.slice(edit.start, edit.end) === edit.text) continue;
            editor.replaceRange(edit.text, editor.offsetToPos(edit.start), editor.offsetToPos(edit.end));
            if (editor.getValue() === was) return false;
        }
        return true;
    }

    // Writes through an open editor when there is one (the editor keeps its own folds), else
    // through the vault in one read-modify-write, moving the saved folds to match. `heading` as in
    // blockEdits. { error, heldBack } when the open note didn't take the change.
    /**
     * @param {TFile} file
     * @param {string} block
     * @param {{ onlyIfChanged: boolean, heading?: boolean }} options
     * @returns {Promise<WriteResult>}
     */
    async writeBlock(file, block, { onlyIfChanged, heading = true }) {
        const apply = (/** @type {string} */ content, /** @type {TextEdit} */ edit) => content.slice(0, edit.start) + edit.text + content.slice(edit.end);
        // What to do to `content`: [edits in order], or { error }. Nothing when it's already right.
        /** @type {(content: string) => { edits?: TextEdit[], error?: string }} */
        const plan = (content) => {
            const edits = this.blockEdits(content, block, { onlyIfChanged, heading });
            return edits.error ? edits : { edits };
        };

        const view = app.workspace.getLeavesOfType("markdown").map((l) => /** @type {SomeView} */ (l.view)).find((v) => v?.file === file && v.editor);
        if (view) {
            const p = plan(view.editor.getValue());
            if (p.error) return p;
            if (!this.applyInEditor(view.editor, p.edits)) return { error: "the open note didn't take the change", heldBack: true };
            return { wrote: p.edits.length > 0, inserted: p.edits.some((e) => e.inserted) };
        }
        let /** @type {WriteResult} */ result = { wrote: false };
        let steps = /** @type {{ before: string, edit: TextEdit }[] | null} */ (null);      // [{ before, edit }] for moving the saved folds
        await app.vault.process(file, (content) => {
            const p = plan(content);
            if (p.error) { result = p; return content; }
            if (!p.edits.length) return content;
            steps = [];
            let current = content;
            for (const edit of p.edits) {
                steps.push({ before: current, edit });
                current = apply(current, edit);
            }
            result = { wrote: true, inserted: p.edits.some((e) => e.inserted) };
            return current;
        });
        if (steps) {
            const saved = app.foldManager.load(file);
            if (saved && saved.lines === steps[0].before.split("\n").length) {
                let folds = saved.folds, after = steps[0].before;
                for (const { before, edit } of steps) {
                    folds = this.shiftFolds(folds, before, edit.start, edit.end, edit.text);
                    after = apply(before, edit);
                }
                await app.foldManager.save(file, { folds, lines: after.split("\n").length });
            }
        }
        return result;
    }
}
