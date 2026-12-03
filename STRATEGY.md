# Strategy app (founders only)

Private workspace for Zeronix's yearly plan (Vision 2027): what was agreed, who is responsible, how far it has got,
and how the business is doing. Route `/strategy`, code in `src/app/(app)/strategy/` and `src/lib/strategy/`.

Made simple on 2026-12-03 at the owner's request ("extremely simple: a founder understands what needs to be done
within 30 seconds"). Before that it had five levels, focus initiatives, a weekly check-in and an ideas inbox; those
were dropped. Their tables stay and nothing was deleted (migration 0079_strategy_simple).

## Who can see it
- **Founders only: admins, and users with the Founder switch** (users.is_founder, Admin › Users › apps menu or Add
  user; Zeronix install only). The switch opens Strategy and nothing else: the person keeps their role and apps. Pages
  call `requireStrategy()` (404 for anyone else); every server action calls `assertStrategy()` (Zeronix edition +
  founder + punched in). The app is `adminOnly` in `lib/apps.ts`, so it is not in the normal app picker.
- **Zeronix only.** `zeronixOnly` app; `/strategy` and `/api/strategy/` in `ZERONIX_ONLY_PATHS`. Never in SaaS.
- **Never shown to staff.** Strategy work lives in its own `strategy_*` tables, not the shared `tasks` table, so it
  never reaches the Tasks app, My Day, the bell, chat or the MCP tools. Attachments are in `strategy_files`, not the
  Files app (whose "All data" users see every unlinked file). Strategy sends no notifications.

## Plan › task › subtask
One table, `strategy_items`. A parent is always exactly one level up (`lib/strategy/rules.ts`), so loops are
impossible. The rows of one year sit in a `strategy_plans` container (Vision 2027) that the pages never show; a new
plan goes into the newest one not archived, made on first use.
- **Plan**: name, description, category, main responsible founder (`owner_id`), start date, target completion date
  (`due_date`), priority, status, notes, attachments. Its completion is worked out, never typed in.
- **Task**: title, description, responsible (`owner_id` + `co_owners`), contributors, reviewer, start date, deadline,
  priority, status, "done means", notes, subtasks, comments, attachments and completion evidence.
- **Subtask**: name, responsible (null = the task's, shown as the task's person), deadline, status, notes.
- Statuses: not started, in progress, blocked, waiting for review, done, cancelled, on hold (`deferred`). Blocked, on
  hold and cancelled need a reason. Nothing is done while something under it is open.
- **A task follows its subtasks** (`taskAfterSubtasks`): done (or waiting for review) once every subtask is finished
  and one is done; back in progress when a subtask opens again.
- **Review**: with `reviewer_id` set, "done" by anyone else becomes "waiting for review" until the reviewer confirms
  it (`reviewItem`) or sends it back with a note. Only done counts.
- **Remove** archives the item and everything under it (`archived_at`); every read leaves archived rows out. Every
  change goes to `strategy_events` (comments, status, edits, files, reviews): the history on each page.

## Pages
- **Plans** (`/strategy`): tiles (active plans, overall completion, completed / pending / overdue / blocked tasks),
  one card per plan with its progress bar, each founder's progress, the next 8 open deadlines, and (once work is
  finished) completed per
  month and completion by plan (`lib/strategy/dashboard.ts`). Add plan here.
- **A plan** (`/strategy/plans/[id]`): its facts and bar, its tasks as a tree (the arrow shows a task's subtasks; tick
  either; finished tasks folded), notes,
  attachments, comments and history. Add task here.
- **A task** (`/strategy/tasks/[id]`): facts, the review bar, subtasks as a checklist with a type-and-Enter box,
  notes, completion evidence, attachments, comments and history.
- **My tasks** (`/strategy/tasks`): the person's tasks (and subtasks given to them on someone else's task), soonest
  deadline first, 25 a page, each task opening to its subtasks; filters for person, status, deadline, category and
  priority, kept in the URL.
- **Pulse** (`/strategy/pulse`): the business pulse below, plus a plans line and Goals & KPIs.
- **Settings**: sales target and Eazytime word, the plan file import, the template library, the KPIs.
- **How it works** (`/strategy/help`): plain-words guide, no screenshots. Keep it in step when rules change.
- Attachments: `POST /api/strategy/files` (multipart `file`, `itemId`, `kind` = file | evidence), `GET
  /api/strategy/files/[id]`; founders only, 20 MB per file, the Files app's allowed types.

## How progress is counted (`lib/strategy/progress.ts`)
- **Leaves** are the tasks and subtasks with no children in scope. Cancelled and on-hold items, and everything under
  them, are out of scope.
- **Completion** = done leaves ÷ all leaves (weights stay 1; the column is kept). Nothing in scope shows **N/A**.
- Overdue and blocked leaves stay in the count. Parents are never counted on top of their children.
- **Per founder** counts the leaves whose main responsible person they are (a subtask's own, else its task's).
- The task tiles (completed, pending, overdue, blocked) count tasks, not subtasks.

## Templates
Twelve categories (`lib/strategy/templates.ts`): Finance, Sales, Purchase, Marketing, Hiring, Technology,
Partnerships, Product Development, Service Development, Weaknesses, Suggestions, Things to Change. Each has usual
steps: adding a plan with one makes the steps tasks; adding a task makes them subtasks. They are copied into
`strategy_templates` once; founders change them in Settings and code never overwrites a changed one.

## Import format (schema 1.0)
Example: `strategy-seed/Zeronix_Vision_2027_Internal_Seed.json` (internal, not committed). Page: Settings › Import.
The file has five levels; `seedRows()` in `lib/strategy/import.ts` maps them to three:

| File part | Becomes |
|---|---|
| `plan_key`, `name`, `start_period`, `end_period` | the container (matched on `plan_key`) |
| `pillars[]` | merged into plans by `PLAN_GROUPS` (owner's grouping): Governance & Risk, Finance & Operations, Sales & Purchase, Marketing & Market Intelligence, Product Services & Partnerships, Hiring; a pillar not named there becomes its own plan |
| `objectives[]` | a list in their plan's notes |
| `initiatives[]` | tasks (start = planned month; deadline = its last day when "month ends" is ticked) |
| `initiatives[].tasks[]` | subtasks (no own owner when the role is the task's) |
| `…tasks[].subtasks[]` | a "- step" list in the subtask's notes |
| `observations[]` | tasks in the plan `OBSERVATION_PLAN` names, category by type |
| `metrics[]` | Goals & KPIs (key = the name as a slug) |
| `roles[]` | each given to a founder; roles not hired yet get an **interim** founder (owner 2026-12-03: FIN and MKT → STR, TECH → SW, S1 and S2 → COM) |

Rules:
- **Check** runs the whole import inside a transaction and rolls it back, so the report is exactly what Apply does.
- Re-import is safe: items match on their file id. An item edited in the app (`edited_at` set) is **kept** and
  listed; untouched items take the file's values; untouched items the file no longer has are **archived**; an
  archived item the file has again comes back. No notifications.
- Refused: duplicate ids, references to nothing, roles not listed, a role given to someone who is not a founder.
- Each import is recorded in `strategy_imports` and in the audit log.

## Business pulse (`/strategy/pulse`, `lib/strategy/pulse.ts`, rules in `forecast.ts`)
Read only, from the other apps: sales (invoices less credit notes, before VAT), gross and net profit (ledger, only
after the cut-over), cash, money owed both ways, leads, quotes, quote win rate, calls, lead sources, Eazytime.
- **Forecast for next month** = orders not yet invoiced × 90% + waiting quotes × quote win rate + open deals with no
  quote × stage chance × timing. With three or more months of sales since the first sale, half of it is the average of
  the last three months. Low and high swing the uncertain part by ±50%; orders to invoice count as sure.
- Rates are measured from our own records once there are 8 cases; until then the stated assumption is used and the page
  says so (quote win 30%; stage chances 5–65%).
- **What to push**: gap to `strategy_sales_target` ÷ (average won quote × win rate) = more quotes; ÷ quotes per call
  (last 90 days) = more calls. Plus things to chase: overdue invoices, waiting quotes, quiet deals, the best lead
  source, Eazytime renewals.
- **Eazytime** is billed yearly: invoice lines containing `strategy_eazytime_match` (default "eazytime"). Active =
  billed within 365 + 30 days; MRR = their yearly fees ÷ 12; churned = lapsed within the last year.
- **KPIs** with a live source show it on Pulse (`liveKpis`): plan completion, on-time, gross and net profit (last full
  month), quote win rate (once measured), MRR, Eazytime customers. The rest stay "Not measured".
- **Snapshots** (`strategy_snapshots`, worker `src/worker/strategy.ts`, every 3 hours): the running month is saved;
  when a month ends it is closed with final figures and never changes. Its saved forecast is compared with the actual
  month on Pulse ("How past forecasts did").
- Claude connector: read-only tool `business_pulse`, offered only to people who can open Strategy.

## Left in the database, not used by the pages
`strategy_check_ins`, `strategy_entries` (the old inbox), `focus_quarter`, `planned_month`, `weight`, `tags`,
`budget_aed`, `fields`, `strategy_templates.fields`. Drop them only if the founders confirm they will not come back.
