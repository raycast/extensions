# FreeAgent Root Search widgets

Raycast 2.16 added widgets: cards above Root Search results, built from fixed templates. Users can add at most four across all extensions, so each FreeAgent widget answers one question and earns its slot.

## Widgets

### 1. To Do (`Widget.List`, rows)

What needs doing, most urgent first:

- `N invoices overdue` with the overdue total. Opens List Invoices.
- `N transactions to explain`, the sum of `unexplained_transaction_count` and `marked_for_review_count` across bank accounts (one request). Opens List Unexplained Transactions.
- Each tax timeline item: nature and description, `amount_due`, and "in N days". Icon tint by days left: red ≤ 7, orange ≤ 30, secondary otherwise.

Card action opens FreeAgent. Empty state: "All caught up". Interval 1h.

### 2. Money (`Widget.Stats`)

Order matters, because narrow cards show only the first number.

- **In the bank**: sum of active business bank accounts in the company currency, leaving out credit cards. Tooltip lists each account.
- **Owed to you**: sum of open invoices' `due_value`.
- **Overdue**: overdue `due_value`, with a red ring of overdue ÷ owed.
- **Unbilled time**: £ value of unbilled timeslips (hours × task rate; day rates divided by the project's `hours_per_day`). Tooltip shows the hours.

Each stat opens its list. Interval 30m.

### 3. Unpaid Invoices (`Widget.List`, rows)

Open and overdue invoices, overdue first, then by due date. Client, reference, amount, and "N days overdue" (red) or "due in N days". Click opens the invoice in FreeAgent. Other actions: Copy Reference and Open Contact. Card action launches List Invoices. Empty state: "Nothing outstanding". Interval 30m.

### 4. Timer (`Widget.Timer`, stopwatch)

`startedAt` is the running timeslip's `timer.start_from`, which FreeAgent already backdates by the time logged earlier. Title is the task, subtitle is project · client.

- Running: Stop Timer (primary, saves the hours) and Open Timeslip.
- Not running: empty state "No timer running", primary Start Timer… submenu of tasks from your timeslips in the last 14 days. Picking one resumes today's timeslip for that task, or creates one, then starts its timer.

Only the current user's timer. Interval 10m.

All widgets also refresh whenever Raycast opens.

## Architecture

- Upgrade `@raycast/api` to `^2.16.0` and `@raycast/utils` to `^2.3.3`.
- `src/hooks/useWidgetToken.ts`: reads stored tokens without prompting. With tokens, `provider.authorize()` only refreshes. Without, the widget renders its template with a "Not connected" empty state and a Connect FreeAgent action that runs the interactive sign-in (only allowed from an action).
- Each widget fetches with `useCachedPromise` and passes `isLoading` straight through.
- New service functions in `src/services/freeagent.ts`: `fetchOpenInvoices` (`view=open_or_overdue`), `fetchRunningTimeslips`, `startTimer`, `stopTimer`, `fetchUnbilledTimeslips` (nested). `BankAccount` and `TimelineItem` types gain the new fields.
- Files: `src/widgets/to-do.tsx`, `money.tsx`, `unpaid-invoices.tsx`, `timer.tsx`, declared in a `widgets` array in `package.json`.
- "Open the full list" actions use `launchCommand` with `LaunchType.UserInitiated`.

## Errors

A failed fetch keeps the template and switches the empty state to "Couldn't reach FreeAgent" with a Retry action. No toasts outside actions.

## Testing

- Pure functions for the unbilled value, urgency tint and relative-due text, covered by one assert-based check script.
- `npm run lint` and `npm run build` pass.
- Each card checked in Raycast under `npm run dev` at quarter, half and full width.
- Start and Stop Timer exercised against the live account only with the user's go-ahead, and the test timeslip deleted afterwards.

## Out of scope

Drafts-to-send row, cash-flow chart, other users' timers.
