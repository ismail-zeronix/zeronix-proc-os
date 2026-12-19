# Zeronix Portal: Tasks

Status key: [ ] todo, [~] in progress, [x] done. Update this file when a task is finished (date in brackets).
Plan: see PLATFORM-PLAN.md.

## Phase 0: Housekeeping
- [x] 0.1 Commit current uncommitted changes (admin/actions, llm, worker) [2026-10-21]
- [x] 0.2 Create branch `portal` [2026-10-21]

## Phase 1: Portal shell
- [x] 1.1 Add `src/lib/apps.ts` registry + `allowedApps()` (+ unit tests) [2026-10-21]
- [x] 1.2 Add `users.apps text[]` column + migration [2026-10-21]
- [x] 1.3 Add `requireApp(key)` in `lib/auth/session.ts` (DB check, also rejects inactive users) [2026-10-21]
- [x] 1.4 Move procurement pages under `src/app/(app)/procurement/` and add `procurement/layout.tsx` [2026-10-21]
- [x] 1.5 Add redirects for old URLs in `next.config.ts` (keep query strings) [2026-10-21]
- [x] 1.6 Fix internal links, `redirect()` calls, global search and `/api/search` result URLs [2026-10-21]
- [x] 1.7 Generic sidebar from per-app nav config (`lib/app-nav.ts`), "All apps" link on top [2026-10-21]
- [x] 1.8 `AppHeader`: brand, apps switcher, search, theme toggle, user menu (sign out) [2026-10-21]
- [x] 1.9 Thin `(app)/layout.tsx`; `(home)` group layout without sidebar [2026-10-21]
- [x] 1.10 Admin: per-user Apps checkboxes + save action; non-admin redirect to `/` [2026-10-21]
- [x] 1.11 `requireApp("procurement")` on procurement pages, server actions, `api/export`, `api/import/excel` [2026-10-21]
- [x] 1.12 Branding text (login, metadata titles, sidebar title) and README update [2026-10-21]
- [x] 1.13 Verify: typecheck, lint, tests, manual role check, old-URL redirects [2026-10-21]

## Phase 2: Home screen
- [x] 2.1 `app-tile.tsx` + tiles grid from registry (allowed apps only, soon tiles admin-only) [2026-10-21]
- [x] 2.2 Greeting + date + daily quote (`lib/quotes.ts`, ~60 lines, day-of-year pick) [2026-10-21]
- [x] 2.3 "This week" tiles: procurement numbers live; sales numbers when Sales exists (procurement done; sales numbers join in Phase 6) [2026-10-21]
- [x] 2.4 Widget slots with empty states: My tasks, Latest emails, Pipeline, Price moves, Needs attention (tasks/email/pipeline/tip shown as admin-only placeholders until built) [2026-10-21]
- [x] 2.5 Tile badges (lists to review, tasks due) (procurement badge done; tasks badge in 3.4) [2026-10-21]
- [x] 2.6 Suspense per widget; mobile layout check (Suspense done; check phone width in a browser) [2026-10-21]
- [x] 2.7 Tip of the day slot (wired to Knowledge in Phase 4) (placeholder card; real tip in 4.6) [2026-10-21]

## Phase 3: Tasks
- [x] 3.1 `tasks` table + migration [2026-10-21]
- [x] 3.2 Tasks app: My tasks, Team tasks (admin), add/edit/complete, assign to user [2026-10-21]
- [x] 3.3 Quick "Add task" in header and from deal/company pages (header shortcut done; deal/company buttons in Phase 6) [2026-10-21]
- [x] 3.4 Home "My tasks today" widget + overdue highlight + tile badge [2026-10-21]

## Phase 4: Knowledge
- [x] 4.1 Knowledge layout + index + search box [2026-10-21]
- [x] 4.2 Hardware: laptops, corporate preferences, workstations, servers, processor cheat-sheet [2026-10-21]
- [x] 4.3 Sales playbook: corporates, how to talk, objections, genuine-lead check, mindset [2026-10-21]
- [x] 4.4 Finding customers in UAE (incl. Meydan announcements, future Prospecting note) [2026-10-21]
- [~] 4.5 "Last reviewed" dates + team review of content (dates are set; content is drafted by Claude and still needs the team's review)
- [x] 4.6 Tip of the day on Home [2026-10-21]

## Phase 5: Email widget
- [x] 5.1 `mail_accounts` / `mail_messages` tables + AES-GCM helper [2026-10-21]
- [x] 5.2 "Connect mailbox" screen (user menu > My account) with test connection [2026-10-21]
- [x] 5.3 Worker job: IMAP poll every ~5 min (sender, subject, date and read flag only; no message text kept) [2026-10-21]
- [x] 5.4 Home "Latest emails" widget + Open webmail link [2026-10-21]
- [ ] 5.5 Try it against a real mailbox (code is tested up to the mail server, not against a live one)

## Phase 5b: Mail app (read, compose, signatures)
Decided with the owner: light client, no folder management. Inbox list + reading pane, compose / reply / reply-all / forward, per-user signature with the Zeronix logo. Webmail stays for rules, spam and searching other folders.
- [x] 5b.1 Branding profile in Admin (logo upload, company, address, website, layout, colour, confidentiality line) + users get job title / phone / mobile [2026-10-21]
- [x] 5b.2 Signature generator (email-safe HTML + plain text, 4 layouts) with live preview in Admin and on My account [2026-10-21]
- [x] 5b.3 `mail` app in the registry (tile with unread badge) and Mail layout (list + reading pane, mobile friendly) [2026-10-21]
- [x] 5b.4 Live inbox list over IMAP (newest 50, older page), unread state [2026-10-21]
- [x] 5b.5 Read a message: HTML sanitised and shown in a locked iframe, remote images off until "Load images", inline images, mark as read [2026-10-21]
- [x] 5b.6 Attachment download (own mailbox only, size limit) [2026-10-21]
- [x] 5b.7 Compose, reply, reply-all, forward over SMTP, signature added, logo attached inline (CID) [2026-10-21]
- [x] 5b.8 Copy saved to the Sent folder; send log and daily send limit per user [2026-10-21]
- [x] 5b.9 Home "Latest emails" rows open inside the portal; webmail link kept as fallback [2026-10-21]
- [ ] 5b.10 Try with a real mailbox (send to yourself, reply, forward, attachment both ways, check the Sent folder and the logo in Gmail/Outlook). Everything is tested up to the mail server, not against a live one

## Phase 6: Sales basic
Design: one record per opportunity (a lead is a deal at stage "New enquiry"). Everyone with the Sales app sees all companies, contacts and deals (small team, no duplicates), with "Mine" as the default filter. Values are in AED. Stages: New enquiry, Contacted, Requirement confirmed, Sourcing, Quote sent, Negotiation, Won, Lost. Stage changes use a menu on the card (no drag and drop yet).
- [x] 6.1 Tables: companies, contacts, deals, activities (+ closed_at) and migration [2026-10-21]
- [x] 6.2 Sales app live: layout, sidebar (Pipeline, Companies, Contacts), access checks, domain rules (stages, sources, Hot/Warm/Cold) with unit tests [2026-10-21]
- [x] 6.3 Companies and contacts: list + search, add/edit, company page, duplicate warning [2026-10-21]
- [x] 6.4 New enquiry quick form: company, contact, requirement, source in one screen; creates the deal and a first follow-up task [2026-10-21]
- [x] 6.5 Pipeline: board by stage + list view, Mine / Everyone filter, search, move stage menu, "Lost" asks for a reason [2026-10-21]
- [x] 6.6 Deal page: details, requirement, genuine-lead checklist with Hot/Warm/Cold, activity timeline + log a call/WhatsApp/email/meeting/note, follow-up tasks linked to the deal [2026-10-21]
- [x] 6.7 Write email from a deal or contact (Mail opens pre-filled) and the sent email is logged on the deal timeline [2026-10-21]
- [x] 6.8 Home: sales "this week" numbers, pipeline widget, deals needing attention, Sales tile badge [2026-10-21]
- [x] 6.9 Search (Ctrl K) finds companies, contacts and deals [2026-10-21]
- [x] 6.10 Tests: domain rules, and access checks over HTTP (a user without Sales is blocked on pages and APIs) [2026-10-21]

## Phase 6b: Sales UI pass (owner review, see UI-GUIDELINES.md)
- [x] 6b.1 Pipeline: one compact toolbar, list by default, icon toggle for list / board, no search box, "+" on every board column opens the enquiry dialog at that stage [2026-10-21]
- [x] 6b.2 Several people per deal: avatars (DiceBear) stacked in list, board and deal page, assign popover, avatar picker in the enquiry form; "Mine" means assigned to me [2026-10-21]
- [x] 6b.3 Sidebar collapsed by default (choice remembered), "All apps" row removed from every app [2026-10-21]
- [x] 6b.4 Sales Overview dashboard (Recharts): KPI tiles with change vs previous period, pipeline by stage, lead quality, won by owner, new vs won trend, sources / lost reasons, needs-attention tabs; 30d / 90d / 12m and Team / Mine [2026-10-21]
- [x] 6b.5 Compact deal page (tabs: timeline, requirement, lead check, details), company page (tabs), companies and contacts lists, phone layout for the pipeline list [2026-10-21]
- [x] 6b.6 Screens checked in a real browser (headless Edge) at laptop and phone width, light and dark [2026-10-21]
- [x] 6b.7 UI pass for the other apps: Procurement (6c), then Tasks, Knowledge, Mail, Admin and My account (7c) [2026-10-21]
- [ ] 6b.8 Drag and drop on the board

## Phase 6c: Procurement UI pass (same rules as Sales, see UI-GUIDELINES.md)
Layout only: no change to parsing, matching, saving, URL filters, search/export APIs or access checks.
- [ ] 6c.1 Shared AppShell (collapsed sidebar, tight padding) for Sales and Procurement
- [x] 6c.2 Compare: one toolbar (search, sort, Filters popover with active chips, toggles, export), one table for all products with a sticky header and the offers under each product, scrolls inside its panel [2026-10-21]
- [x] 6c.3 Overview: KPI tiles with change vs last week, tabs for lists waiting / recently saved / quiet suppliers, price moves tabs, charts (offers by supplier, offers added per week) [2026-10-21]
- [x] 6c.4 Add price list: compact toolbar, how-it-works popover instead of three cards, icon toggle for Paste / Excel, form fills the screen [2026-10-21]
- [x] 6c.5 Review page: one-row header, Save always visible, grid fills the screen [2026-10-21]
- [x] 6c.6 Price lists, Alerts, Suppliers: one toolbar row each, dense tables [2026-10-21]
- [x] 6c.7 Supplier page (tabs: offers, price lists, live feed) and Product page (tabs: current prices, history) [2026-10-21]
- [x] 6c.8 Checked in a real browser at laptop and phone width, light and dark, and compared with the screens before [2026-10-21]

## Phase 7: Quotes
- [x] 7.1 tables `deal_items`, `quotes`, `quote_items` (migration 0011) [2026-10-21]
- [x] 7.2 Quote tab on a deal: lines with cost, margin and price, saved as you leave a box, totals with VAT and profit [2026-10-21]
- [x] 7.3 Find price dialog (searches Procurement prices); Add uses the offer's cost read on the server plus the default margin [2026-10-21]
- [x] 7.4 Make quote: numbered ZQ-year-0001 (safe when two people save at once), VAT, valid until, terms, lines copied [2026-10-21]
- [x] 7.5 Quote page, clean print / PDF page, Copy as WhatsApp text, Email link [2026-10-21]
- [x] 7.6 Quote status (Sent moves the deal to Quote sent, Accepted marks it Won, Rejected leaves it), Quotes list, Ctrl K finds quotes, Admin defaults [2026-10-21]

## Phase 7b: Punch in / out (work hours, not a full attendance system)
- [x] 7b.1 tables `attendance_punches`, `attendance_absences` (migration 0012); rules in src/lib/attendance.ts [2026-10-21]
- [x] 7b.2 Punch in / out switch next to the welcome message; late punch-in or leaving inside work hours asks for a reason (fixed list or typed) [2026-10-21]
- [x] 7b.3 Until punched in, every click or key press shows an error toast (home link, theme, user menu and sign out still work) [2026-10-21]
- [x] 7b.4 Monthly attendance heatmap on My account and on the new admin user page (/admin/users/[id]); click a day to record a medical or other absence [2026-10-21]
- [x] 7b.5 Admin "Work hours" card: 9:30 AM to 9:30 PM, break 2:30 to 4:30 PM, Sunday off by default [2026-10-21]
- [x] 7b.6 Live UAE clock in the header (dot = punch status); click it to punch in / out from any page, and the gate's toast opens it [2026-10-21]
- [x] 7b.7 Attendance redrawn: small calendar cells (filled = at work, outlined = away), month numbers and an exceptions list with reasons; team heatmap on the Admin overview [2026-10-21]
- [ ] 7b.8 Check in a real browser (switch, reason dialog, blocked clicks, calendar tooltips) at laptop and phone width, light and dark

## Phase 7c: UI pass for the remaining apps (UI-GUIDELINES.md)
- [x] 7c.1 Admin is a sidebar app: Overview (team today + attendance heatmap), Users (dense table, + dialog), AI & feeds, Settings (tabs: work hours, quotes, AI & comparison, branding) [2026-10-21]
- [x] 7c.2 User page: one-row header, stat strip, Attendance / Details tabs [2026-10-21]
- [x] 7c.3 My account: one-row header, Attendance / Mailbox / Email signature tabs (open tab kept in ?tab=) [2026-10-21]
- [x] 7c.4 Tasks: one grouped list, toolbar with Mine / Everyone and person avatars, + to add, notes on one line, done tasks folded [2026-10-21]
- [x] 7c.5 Knowledge: toolbar with search, sections side by side, article page with "more in this section" [2026-10-21]
- [x] 7c.6 Mail: sender avatars, smaller titles (layout was already two-pane) [2026-10-21]
- [x] 7c.7 Checked with headless Edge screenshots at 1440 px and 390 px, light and dark; no page scrolls sideways on a phone [2026-10-21]

## Phase 8: Go-live (see GO-LIVE-PLAN.md part A)
Owner decisions (2026-10-21): accounting stays in Zoho for now, invoice numbers continue from Zoho (owner gives the next number); one delivery and one invoice per order; payments in cash or bank transfer, full or part; credit terms 7 / 15 / 30 days with overdue; a central Files app for documents; office network only; customer list imported later.
- [x] 8.1 Docker web rebuilt with everything (migrations 0011-0015); database port bound to this machine only (was open to the network with the default password) [2026-10-21]
- [~] 8.2 Nightly backups on (database + uploaded files, 14 days in ./backups), one restore tested into a throwaway database. **Still open: copy backups off this machine**
- [ ] 8.3 Change the default admin password (left for the owner so nobody is locked out); AUTH_SECRET is long and random (checked)
- [x] 8.4 Users change their own password (My account → Password) [2026-10-21]
- [x] 8.5 Login lockout after 5 wrong passwords for 15 minutes, failed logins logged, admin reset unlocks [2026-10-21]
- [x] 8.6 Access: office network only, http://<server>:3200 [2026-10-21]
- [~] 8.7 Settings → Documents built (our TRN, bank, IBAN, invoice series, default terms). **Owner to fill in; an invoice cannot be issued without our TRN**
- [x] 8.8 Full check: typecheck, lint, 186 tests, build (scratch _*.ts files are kept out of Docker by .dockerignore) [2026-10-21]
- [ ] 8.9 Import companies and contacts from Excel/CSV (owner will send the list later)
- [x] 8.10 End-to-end test of quote → order → delivery → invoice → payment in a real browser (headless Edge) and in tests [2026-10-21]
- [x] 8.11 Punch-in rule enforced on the server (every app action and file upload) [2026-10-21]
- [x] 8.12 Knowledge → Using the portal: daily routine, quote to money [2026-10-21]
- [x] 8.13 Error log: every server error saved with page and user (instrumentation onRequestError), Admin › Errors shows the last 100 [2026-10-25]

## Phase 9: Sales orders and delivery (one delivery per order)
- [x] 9.1 Tables sales_orders, sales_order_items (migration 0014) [2026-10-21]
- [x] 9.2 Convert to order on the quote (PO number/date, credit terms, delivery address); quote Accepted, deal Won; Orders list (To deliver / To invoice / Invoiced) and order page [2026-10-21]
- [x] 9.3 Mark delivered gives the delivery note number (ZDN-year-0001); delivery note print with signature boxes; proforma invoice print; cancel order (before invoicing) [2026-10-21]
- [x] 9.4 Customer PO and signed delivery note uploaded on the order (Files tab) [2026-10-21]
- [ ] 9.5 Buying checklist per line and "To buy" list (not asked yet)
- [ ] 9.6 Partial deliveries (not needed for now)

## Phase 10: Tax invoices and credit notes
- [x] 10.1 Tables invoices, invoice_items, credit_notes; invoice numbers from the Admin series (prefix + next number + digits), no gaps, safe when issued at the same moment [2026-10-21]
- [x] 10.2 Make invoice (Accounts) from a delivered order, locked once issued; UAE tax invoice print with both TRNs, date of supply, VAT per line, amount in words, bank details [2026-10-21]
- [x] 10.3 Invoices list (Not paid / Overdue / Paid / Cancelled) and invoice page [2026-10-21]
- [x] 10.4 Cancel invoice with a full credit note (ZCN-year-0001); the order can be invoiced again [2026-10-21]
- [ ] 10.5 Email the invoice as a PDF from the portal (today: Print → Save as PDF, then attach)

## Phase 11: Payments and receivables
- [x] 11.1 Payments table, receipt voucher (ZRV-year-0001), cash or bank transfer, full or part; bank transfers need a reference [2026-10-21]
- [x] 11.2 Void a payment with a reason (kept on record) [2026-10-21]
- [x] 11.3 Accounts overview: owed, overdue, due in 7 days, collected this month, ageing chart, open invoices most-overdue first [2026-10-21]
- [x] 11.4 Customers with balances; statement of account for a period, print/PDF [2026-10-21]
- [x] 11.5 Collection task for the deal owner on the due date, closed automatically when paid [2026-10-21]
- [ ] 11.6 Post-dated cheques (not taken for now)

## Phase 12: Alongside 9-11
- [x] 12.1 Accounts app: issue invoices and record payments only for admins and people given Accounts in Admin → Users [2026-10-21]
- [~] 12.2 Every order, delivery, invoice, payment, void and cancellation is written to the deal timeline with who and when; a separate audit log is still open
- [x] 12.3 Excel (CSV) export of every report for the accountant (Accounts › Reports) [2026-10-25]
- [x] 12.4 Document settings: invoice prefix, next number, digits, default terms, bank [2026-10-21]
- [x] 12.5 Notifications (plan: ~/.claude/plans/now-i-want-to-glimmering-graham.md): header bell with unread badge (red when critical), Alerts / Assigned / All tabs, read and snooze; /notifications page with open / resolved and priority filters, admins also get a Team view. Assignment lines (deal assigned, task given by someone else, project manager, quote accepted / rejected). 9 rules checked every 5 min by the worker in working hours (lead not contacted, quote not sent, quote sent with no follow-up, quote expiring, deal follow-up time, deal quiet, expected close passed, task due / overdue, project past target); each fires heads-up → due → critical once and resolves itself when the work is done. New "Next follow-up" date-time on deals. Live push over the chat stream with toast, chime and desktop alert for High / Critical. Morning "Your day" email and admin team summary from a mailbox picked in Admin › Settings › Notifications, where the rules are switched on/off and their limits set [2026-11-04]. Still open: overdue invoices / bills rules for Accounts
- [x] 12.6 Files app: shared documents with folders, search, upload up to 20 MB (PDF, images, Office, CSV, zip, email), linked to orders and invoices, uploader or admin can delete; stored on a Docker volume and in the nightly backup [2026-10-21]

## Phase 13: Projects app (plan: ~/.claude/plans/lets-brainnstrom-new-app-shimmering-cascade.md)
- [x] 13.1 Foundation: deals have a kind (Product / Project) chosen on the new-deal form or the deal Details tab; a project deal opens a project numbered ZPJ-year-0001 with a type (CCTV, networking, server room, access control, AV, office IT, software, other) [2026-10-23]
- [x] 13.2 Projects app: overview dashboard (in progress, leads, quoted, won and completed this month, by phase, by type, per month, needs attention), list grouped by phase with a board view, project page with site & plan, tasks, quotes & orders, timeline; Sales pipeline gets a Products / Projects filter [2026-10-23]
- [x] 13.3 BOQ: projects are priced in sections (ready-made per project type, editable) with kind of line (material, labour, service, lump sum), unit, optional extras, section margin, cost / margin per section; Make quote from the BOQ copies sections and units (ZQ series), the quote print and WhatsApp text are grouped by section; on a project deal Sales shows a BOQ card instead of the product line editor [2026-10-23]
- [x] 13.4 Checklist per project type: every new project gets its type's tasks in three groups (Survey & proposal, Work on site, Handover); survey dates count from opening, work and handover dates follow the start date (hand-picked dates stay); the whole project team can tick, add, reorder and reassign; required tasks must be done before "Completed" (an admin can override, written to the timeline); tasks show in Tasks and on Home linked to the project; Admin > Settings > Projects edits types, default BOQ sections and starting checklists [2026-10-23]
- [x] 13.5 Proposal editor (Projects > project > Proposal): blocks for cover, heading, text (bold, lists, links, alignment, highlighted note), table, price from the BOQ (every item or section totals, optional extras), payment schedule (shares of the total with VAT), timeline, terms (standard texts + a shared library), signatures, divider, page break; outline on the left with drag to reorder; "+" between blocks or "/" in an empty text to add; autosave a second after each change, refusing to overwrite a newer version; start from the standard proposal or a saved template, save as template [2026-10-23]
- [ ] 13.5b Image block (cover photo, site photos) through the Files app
- [x] 13.6 Proposal print / PDF / email in Zeronix's own layout (dark full-page cover, quotation header, numbered sections, bordered quotation table with totals inside, bank details, signature and stamp; PDF with running header and page numbers after the cover); Make quote freezes the proposal with the quote (the quote print, PDF, email and accept-to-order use the frozen copy); project quotes valid 14 days with project terms; Admin > Settings > Documents: email, phones, trade licence, white logo, signature, stamp [2026-10-24]
- [ ] 13.7 Project procurement (buy list from the BOQ material lines, Find price), expenses with receipts, budgets, profit
- [ ] 13.8 Payment milestones: PI per milestone, advance receipts on the order
- [ ] 13.9 Completion report, Zeronix completion certificate (ZPC), signature and stamp images in Admin, one final invoice with advances applied (one line per BOQ section)
- [ ] 13.10 Home tile badge and widget, Ctrl K search, company Projects tab

## Phase 14: Team chat (plan: ~/.claude/plans/i-ineed-to-add-eager-falcon.md)
- [x] 14.1 Foundation: chat tables (conversations, members with read position, messages, reactions, chat settings); live delivery over Server-Sent Events with Postgres LISTEN/NOTIFY (no extra service; `/api/chat/stream`); chat button bottom-right on every page once punched in (Alt+C, Esc), opening a panel upwards (full screen on a phone); direct messages with a people picker (online first), unread counts on the button and per conversation, "Seen", online dots, unsent drafts and the open conversation kept per browser; chat is for every active user (not an app toggle) [2026-10-24]
- [x] 14.2 Channels (public or private, join, add/remove people, rename, topic, leave, archive; the owner or an admin manages; owner leaving hands over), deal threads (Chat tab on the deal and the project, the deal's team is in it and follows assignee changes, admins / "All data" users can open any, gone with the deal), quoted replies, thread replies, emoji reactions, edit and delete (admins can delete anyone's), "typing…", who has read up to where in channels; widget tabs Chats / Deal threads [2026-10-24]
- [x] 14.3 @mentions and record cards: `@` people picker and `#` record picker (deals, quotes, orders, invoices, companies, products) in chat, the deal timeline, company notes and task notes; mentions show as chips; each person mentioned gets a live card in the widget Activity tab (deal, company, task, or the chat message), in channels and deal threads only for members and never for a DM; a locked card for people who may not see the record, a warning before saving (admins can add them to the deal); `#` records show as cards under the message; editing task notes tells only people newly mentioned [2026-10-24]
- [x] 14.4 Card buttons (Mark done / Reopen on tasks, Mark sent / Accepted / Rejected on quotes, Mark delivered today on orders, Follow-up task on deals; the record's own rules apply, a line is written in the conversation and every open card refreshes); status online / away (tab in the background 5 min) / do not disturb for 1 h, 4 h, until tomorrow 8:00 or until turned off, shown live as coloured dots; chime and desktop notifications (one tab alerts, not while reading, muted or on do not disturb); mute a conversation for 1 h, 8 h or for good; full `/chat` page (also in Ctrl K and the widget pop-out button) with message search across your conversations. No home tile: chat is not a per-user app, and the chat button shows the unread count on every page [2026-10-25]
- [ ] 14.5 Polish: keyboard shortcuts, empty states, screenshots
- [x] 14.6 Website chat (branch `dev`): widget for www.zeronix.ae in `widget/` (one plain script, Shadow DOM, served at `/widget/zeronix-chat.js`, demo at `/widget/demo.html`); a chat starts when a visitor lands, every punched-in CRM user's portal rings (own trill, repeats every 3 s, blinking tab title, desktop notice) until someone accepts or the visitor leaves; lead form (name, email, phone, company, question) before chatting; visitor sees who in sales is online, the agent's name once accepted, typing, ended; Website tab in the chat widget and /chat (Waiting / Live / Ended 7 days, Accept, Take over, End, contact strip); admin picks "ring for every visitor" or "only after the form"; public endpoints `/api/widget/*` limited to WEBCHAT_ORIGINS and rate limited [2026-10-30]
- [x] 14.7 Website chat round 2: space key fixed on zeronix.ae (its SmoothScroll.js took a space typed in the widget as "scroll"; keys and wheel now stay inside the widget); zeronix.ae theme (#019297 / #042A2D / #4CAF50 / #F2F1ED, Raleway); chat pops up after 20 s or at 60% scroll once per visit (an invitation on phones); greeting and quick replies first, the lead form appears in the chat once they start typing; End asks inside the widget and offers a call back; 1-5 stars + feedback chips + comment after the chat; the whole chat, visitor details, pages visited and rating saved as JSON (web_chats.snapshot); Chat app tile on home for everyone (unread badge); Chat page shows a visitor details panel beside website chats; Save to leads (CRM lead at New, source Website, chat on the timeline) and a Website badge on Leads/Deals [2026-10-30]
- [x] 14.8 Chat app layout and visitor insight: Chat app uses the app frame (sidebar: Team chats / Website chats with badges, full width and height); team and website chats on separate pages; Website chats page = list (search, Waiting/Live/Ended filter, place and returning-visitor line) | chat | visitor details (24-28rem, a drawer below xl, no sideways scroll); visitor details: contact buttons, IP location (ipwho.is / ipinfo.io) with map, local time and network owner, exact place if they allow location (asked after the form; OpenStreetMap address), device / OS / browser / model (client hints), screen, hardware, connection, languages, referrer, landing page, UTM and ad click ids, visit count and first seen, every page with time spent and scroll depth, earlier chats from the same browser [2026-10-30]
- [ ] 14.9 Website chat next: email the transcript to the visitor; office-hours message; chat reports (ratings, response time)
- [x] 14.10 Website chat, bots and lead capture (migration 0048): bots no longer start chats or ring (widget off for bot user agents and `navigator.webdriver`; a chat starts only after a mouse, touch or key action; `isBot` on `/api/widget/session`; portal `robots.txt` blocks all crawling; old bot chats deleted); agents see the visitor's message box live before Enter, and text never sent stays as "Typed but not sent"; partial leads (form fields saved as typed, an email or phone picked out of the message box, listed as Partial, can be saved to leads); visitor panel adds a hot / warm / cold lead score with reasons, likely company from the network (company / home or mobile / data centre), CRM match by email, email domain or network, known visitor from an earlier chat, and clicks on call, WhatsApp and email links, downloads and copies on the site; rules in `lib/webchat/qualify.ts` [2026-11-07]

## Phase 15: CRM + Accounts restructure (plan: ~/.claude/plans/i-want-to-change-fluttering-crab.md)
Owner decisions (2026-10-25): Sales renamed CRM; quotes, orders, customers move to Accounts; sales staff quote at an Accounts "sales" level; the portal replaces Zoho Books for bills, payments and reports; no purchase orders.
- [x] 15.1 CRM app (/crm): Overview, Deals, Companies, Contacts; deal Quotes tab read only; stages Qualified / Pricing; old /sales links redirect [2026-10-25]
- [x] 15.2 Accounts levels (sales / finance) in Admin › Users; quote builder, quotes, orders, customers in Accounts; To invoice merged into Orders [2026-10-25]
- [x] 15.3 Purchases: supplier bills, expenses, payments made (ZBL / ZPV), supplier billing details, real cost and profit on orders [2026-10-25]
- [x] 15.4 Reports: P&L, VAT, receivables, payables, sales, profit per order, cash; CSV export [2026-10-25]
- [x] 15.5 Opening balances from Zoho (customer invoices and supplier bills) [2026-10-25]
- [x] 15.6 Sales app split from Accounts: CRM = leads and deals, Sales = customers, quotes, orders, Accounts = invoices, payments, purchases, reports (the Accounts levels are gone) [2026-10-25]
- [x] 15.7 Mark as won (existing company, winning quote or agreed terms, missing details become a task); TRN and address checks on orders and invoices; deal header and linked timeline [2026-10-25]
- [x] 15.8 Standalone quotes (no deal needed): quotes and orders may have no CRM deal; quote carries customer, contact, salesperson, payment terms, notes; one two-column quote page for new and edit; CRM Leads page with Qualify [2026-10-26]
- [ ] 15.9 Owner: enter opening balances at the cut-over date; give Accounts only to the accounts person

## Phase 16: Prospecting app (plan: ~/.claude/plans/lets-plan-the-prospecting-memoized-horizon.md)
Owner decisions (2026-10-30): fully independent app; separate cold-email domain; no AI in v1 (people research and write, a queue sends); Python scraper service; a reply with a real requirement is converted to a CRM lead.
- [x] P.1 Foundation: tables + migration 0039, app live, Overview, Prospects list and page, manual add, CSV/Excel import, dedupe, scoring, signals, do-not-contact list, segments and sources [2026-10-30]
- [x] P.1b Settings: several sending mailboxes (login test, warm-up limit, days and hours, signature, on/off) and several AI providers (Claude, OpenAI, Gemini, OpenAI-compatible, Ollama; key test, default, uses) [2026-10-30]
- [x] P.2 Research button (prospect page and bulk): Python/Scrapy scraper container reads the company website for emails, phones, people, LinkedIn, hiring and website health and updates the prospect; AI (Gemini/Claude with web search) only when the website shows no contact or there is no website, max once per company per 30 days and a daily limit [2026-10-30]
- [x] P.2b AI settings: OpenRouter with free models (daily refresh, automatic switching, resting failed models, out-for-the-day then next provider), free AI reading step in research, paid web search only when allowed [2026-10-31]
- [ ] P.3 Source spiders (Meydan, DIFC, ADGM, KHDA, DHA) + generic listing spider, each after its terms are checked
- [x] P.4 Research checklist, accept/reject suggestions, scoring, do-not-contact check against CRM (CRM match by name, domain or contact email blocks enrolling)
- [x] P.5 Templates, sequences, Review queue (approve first email to queue); campaigns; pagination on every Prospecting table
- [x] P.6 Sending engine: caps/ramp/window, spread sends, threading, admin signature + logo, To main + Cc others, reply-to-unsubscribe (mailto List-Unsubscribe; no https one-click yet), pause switches
- [x] P.6b Campaign chat (/prospecting/campaigns/new): industry, how many, offer, AI example, follow-ups, start, review or auto; AI writes each first email in the background
- [ ] P.7 Replies: IMAP matching and bounces done (stops sequence, marks replied/unsubscribed/bounced); still open: OOO, Replies screen, reply from portal, Convert to lead
- [ ] P.8 Overview and reports
- [ ] P.9 Owner: buy sending domain, SPF/DKIM/DMARC, 2-3 mailboxes, warm-up, footer address

## Phase 17: Public website (plan: WEBSITE-PLAN.md, branch `website`)
Owner decisions (2026-11-01):
- **Site:** zeronixtech.com ("Zeronix Tech — Business IT, matched to your industry."), beside zeronix.ae. It runs in its own Docker image built only from `website/`, with no DB and no portal files.
- **Content:** business laptops, desktops, workstations and servers for UAE corporates, organised **by industry**: a mega menu, industry hubs, buying guides, comparisons, UAE models with brand specs, and FAQs.
- **Leads:** a "Get B2B pricing" call to action opens the chat (with context) or a quote form filled in from the link.
- **Publishing:** claude-seo content is uploaded as .md in the portal and lands as a Draft, then is published; the byline is the uploader.
- **Analytics:** our own tracker plus Search Console.
- **Design:** premium, using Tailwind v4, shadcn/ui and Motion.
- **Later:** a B2B + B2C shop (WEBSITE-PLAN.md section 11), so the site is built as a catalog now.

- [x] W.1 Foundation [2026-11-01]: `website/` scaffold (Next 16, Tailwind v4, shadcn, Dockerfile), site_* tables and migration, Website app tile, site API key, /api/site/* skeleton and shared contract, compose services (zeronix-site, site-net)
- [x] W.2 [2026-11-01] Brand system (website/BRAND.md, /brand style guide) and home page: layout, mega menu built from data, home sections, site_settings and the Pages editor; home page preview for the owner to approve
- [x] W.3 [2026-11-01] Catalog: industries, categories (spec templates), brands and products in the portal, with product .md upload and links to procurement products; industry hubs, category lists with filters, product pages, brand pages, comparison pages
- [x] W.4 [2026-11-01] Content pipeline: .md/.zip upload of guides and articles, checklist, preview, editor, revisions, publish/schedule and revalidate, guide pages with picks and comparison table, blog, author pages, sitemap, RSS, JSON-LD
- [x] W.5 [2026-11-01] B2B call to action and leads: CtaBar/CtaChooser, widget open() with context and web_chats.site/context, /quote form filled in from the link, quote list, CRM lead and deal (source "Website · zeronixtech.com"), Website › Leads
Owner decisions (2026-11-02):
- **Own database:** the site data moves out of the main DB into its own Postgres container (`zeronix-site-db`). The portal is its only client; the public site still has no DB.
- **SEO first:** keyword research from the web now, real numbers from Search Console once live. The first 6 posts are written from day one to bring leads.
- **Overview:** every analytic as KPIs and charts. **Proper site:** company pages and technical SEO polish.

- [x] W.6 [2026-11-02] Site database: `zeronix-site-db` container (own volume, network, backups), `src/db/site-schema.ts` and `src/db/site-migrations/`, `siteDb` used only by the Website app, `site_authors` and `site_media` (own volume), local data move, main migrations 0046–0048 replaced by one web_chats migration
- [x] W.7 [2026-11-02] Tracker and analytics: cookie-less tracker, /api/t to /api/site/events, first-touch lead attribution, rollups, Overview dashboard (KPIs, trends, funnel, sources, top pages), Analytics page with filters and JSON/CSV export, per-post stats
- [x] W.8 [2026-11-02] SEO workspace and first content (website/content: seo-research.md, keywords.csv, 9 products, 6 posts as upload/*.zip with covers): Website › SEO (keywords, clusters, calendar, CSV import), SEO research, 6 posts with real UAE models, "Quote all picks" call to action
- [x] W.9 [2026-11-02] Search Console (code done; connecting a real account is W.11): encrypted service account, daily import, queries on the Overview, the SEO page and each post
- [ ] W.10 Proper site and go-live (done 2026-11-02: company page type and /[page] route, /contact, 404, OG image, icon, sitemap; left: Lighthouse run and an SEO audit on the live domain): About, Contact, Privacy, Terms, Delivery & warranty; OG images, schema and breadcrumbs, internal links, 404, Lighthouse; production/README steps (site DB, DNS, Caddy route to zeronix-site:3000, env)
- [ ] W.11 Owner: point zeronixtech.com, add the Caddy route, create the Search Console service account, set the site DB and site env values, upload and publish the first posts; optional $5+ OpenRouter credit for `scripts/site-images.ts`
- [ ] E.1–E.6 (later) Shop: prices, B2B/B2C accounts, cart and checkout, web orders into Sales orders, fulfilment, growth (WEBSITE-PLAN.md section 11)

### Store (plan: ~/.claude/plans/snug-percolating-moon.md)
- [x] S.1 [2026-11-03] Home page and header in the store layout, IT service pages (/services), search; then a compact, mobile-first pass over every page
- [x] S.2 [2026-11-03] Products › Import listing: paste a shop's category-page JSON; read in the browser, facts only (part number, brand, short name, specs from the title, category, price incl. VAT) become drafts, a known part number only gets the new price. Pictures: products without pictures go into `site_picture_queue` (site migration 0001) and the worker (`picture-queue.ts`, 3 products a minute) reads each product page's gallery and saves the pictures under new names, in order; it pauses 30 minutes when the shop answers 403/429. Product page gallery (main picture uncropped, thumbnails, swipe, full-screen view). Product editor: price on the site (show / on request / hidden) and "Add pictures from links" (downloaded, new file names, private addresses refused). Monitors / Accessories / Software in the starter catalog
- [x] S.3 [2026-11-03] Store: markup % on imported prices (rounded up to end in 9), "How it's sold" (Sell online / Quote only) and a Sold as column, product page buy box (qty, Add to cart, Buy now), cart, one-page checkout (guest or signed in; order request / cash or card on delivery / bank transfer; portal re-prices from the database), customer accounts by emailed 6-digit code (profile, orders), Website › Orders with statuses and a sidebar badge, Website › Settings › Store (markup, payments, bank details, store mailbox, new-order email). Site migration 0002 (site_customers, site_login_codes, site_orders). Left: choose the store mailbox and real bank details; card gateway later
- [x] S.3b [2026-11-03] Website app lists as data tables (`website/data-table.tsx`): row checkboxes, select page / select all matching, a bar on the bottom edge with bulk actions and pages (50 a page). Products: search, status and category filters; bulk publish (skips no category), unpublish, archive, sell online (skips no price), quote only, move to category, delete (admin). Content, industries, categories, brands: bulk publish / unpublish / archive. Leads and orders paged
- [ ] S.4 SEO and AI search (plan: website/SEO-PLAN.md). Coded 2026-11-04: robots.txt with named AI crawler groups and Content-Signal, /llms.txt and /llms-full.txt (portal /api/site/llms), www → apex 308 (src/proxy.ts), favicon.ico/apple/PNG icons and manifest, Organization + WebSite JSON-LD, product Offer JSON-LD, Google/Bing verification env, IndexNow (key file, ping on publish, /api/indexnow full submit), Brand › Company profiles (sameAs), category count SQL fix. Left: owner go-live steps (SEO-PLAN.md Phase 2), brand presence (Phase 4), Merchant feed, split sitemaps

## Phase 18: Accounts v2 — ledger, UAE VAT, multi-tenant base (plan: ~/.claude/plans/lets-plan-accounts-app-binary-nest.md)
Owner decisions (2026-11-05): one database with `organization_id` + row-level security (enforced in Phase T); IFRS perpetual inventory (order bills = specific cost); ledger opens from a Zoho trial balance on a cut-over date; first release = ledger + core reports + banking & reconciliation; an **Accountant** switch for journals, chart of accounts, reconciliation, VAT filing and the lock date.
- [x] A0 [2026-11-05] Foundation: `organizations` (Zeronix = 1), `organization_id` on users and the money/party tables, `audit_log` (written by every Accounts action, closes 12.2 for money), `doc_series` + `takeSeriesNumber`, `lib/org.ts` (withOrg, orgProfile), `lib/money.ts` (minor units), `lib/tax` regime interface + UAE VAT codes (SR/ZR/EX/RC/IM/OS), Accountant switch in Admin › Users. Migration 0049
- [x] A1 [2026-11-05] Chart of accounts (template `ae-trading` v1, seeded per organisation by `ensureLedger` on first use), journal entries/lines (DB triggers: no UPDATE/DELETE, balanced at commit, lock date, leaf accounts of the same organisation), tax codes + components with accounts, bank & cash accounts, accounting settings, `postEntry`/`reverseEntry` (lib/ledger/post.ts), Accountant sidebar group (Journals, Chart of accounts, Tax codes) shown only with the Accountant switch. Migration 0050. Posting rules for documents move to A2
- [x] A2 [2026-11-05] Every Accounts action posts in its own transaction from the cut-over date on (lib/ledger/rules.ts + documents.ts): invoice (AR / sales / VAT output, SR or ZR), credit note on its own date, receipts, bills (goods to Inventory, or COGS once the order is invoiced), expenses, supplier payments; voids reverse; goods move Inventory → COGS per bill when invoiced and back on cancellation. Accountant › Opening balances: cut-over date, Zoho trial balance import (XLSX/CSV, mapping remembered, AR/AP split per customer/supplier, unmatched kept visible), Post existing documents (preview, idempotent), ledger vs documents checks. Ledger panel on invoice and bill pages. Migration 0051. Left for the owner: pick the cut-over date and export Zoho's trial balance (15.9)
- [x] A3 [2026-11-07] Report centre at /accounts/reports (lib/report-centre.ts, 26 reports in 7 groups, searchable list with stars): P&L with comparison and month by month, balance sheet, cash flow (indirect), trial balance, general ledger, day book (lib/ledger/reports/data.ts, pure statements in build.ts); ageing as of any day, customer and supplier statements, invoice, credit note, receipt, bill and payment registers, purchases, expenses by category, profit per project, sold without a cost, audit trail (accountants), voided and cancelled (registers.ts, from documents, so they work before cut-over). Rows drill down: total → general ledger → journal entry → document. Print (/print/report/[key], landscape when wide), PDF (/api/reports/pdf), real Excel (lib/export/xlsx.ts) and CSV (/api/reports). PDF download on invoice, credit note, receipt, voucher and statement pages (/api/documents/[kind]/[id]/pdf); emailing the invoice (10.5) still open. No migration. Left out of the plan on purpose: cash-basis P&L (IFRS is accrual) and collapsible groups
- [x] B0 [2026-11-07] Tests run on their own procurement_test database, fresh each run, one file at a time (tests/setup-test-db.ts)
- [x] B1 [2026-11-07] Logic fixes after the audit (plan revised same day): goods always go through Inventory and on to cost of goods sold when their order is invoiced, also late bills and goods paid as expenses; new Services and subcontractors category posts straight to cost of sales; Accountant › Closing stock; credit note asks if the goods are coming back (migration 0052); journals on AR, AP and advances name the customer or supplier and cannot predate the ledger; no-VAT purchases coded OS; opening documents and pre-cut-over payments frozen once the opening entry is posted; cut-over unlocks when nothing live hangs on it; statement leaves out removed opening invoices; statement prints for Accounts users; audit trail for TRN, document settings and new suppliers; old receivables/payables report code removed
- [x] B2 [2026-11-07] Accounts works alone: Customers, Quotes, Sales orders and Credit notes pages over the same records (shared views under sales/, the old /accounts redirects are gone); new customer and supplier with no lead or deal; direct invoice typed or from a quote, with product and service lines posting to their own sales accounts; + New menu in the header; receipts and vouchers across several documents through payment_allocations and supplier_payment_allocations (migration 0053, existing payments got one allocation each); money left over is an advance, applied later or taken back off; bills link to an order or a direct invoice; Profit per sale
- [x] B3 [2026-11-07] Sidebar: Sales, Purchases, Accounting, Reports (Settings header comes with B6)
- [x] B4 [2026-11-07] Reports as a tree of folders that open and close (components/tree-nav.tsx on Base UI Collapsible): the current report's folder stays open, open folders are remembered, search opens matches, stars on top
- [x] B5 [2026-11-07] One DataTable on every Accounts list: tick boxes, Excel, CSV and print of ticked rows (lib/list-exports.ts), sort by column and one pager with 25 / 50 / 100 in the URL (lib/list-params.ts, components/list-controls.tsx). Invoices, bills, receipts, vouchers, credit notes and journals page in SQL; customers, suppliers, quotes, orders, to-invoice and expenses page in memory
- [x] B6 [2026-11-07] Accounts › Settings for accountants: VAT registration, tax codes, financial year and lock date, opening balances, bank and cash accounts with a picker on payment forms, posting accounts (migration 0054), document numbers, terms and bank details. TRN, invoice series and bank details left Admin
- [x] [2026-11-07] Production builds hid every server action's message (Minified React error #441): lib/user-error.ts, done for Accounts, shared Sales actions, CRM actions, ledger and auth
- [x] [2026-11-07] The same message fix across the other apps
- [x] [2026-11-07] Accounts overview as a dashboard each person arranges: 31 ready-made widgets, Customize to drag, resize, remove and add, a period at the top (migration 0055, lib/dashboard-widgets.ts, components/dashboard)
- [x] [2026-11-07] Downloads in the background: export_jobs queue (migration 0056), worker makes files one at a time with documents ahead of reports, buttons disable and toast, browser saves each when ready (lib/export-jobs.ts, worker/exports.ts, components/export-button.tsx). Excel and CSV carry up to 200,000 rows, written as a stream
- [x] [2026-11-07] A4 UAE VAT: tax code per line on invoices, bills and expenses (migration 0057, lib/tax/doc-tax.ts); partial credit notes and supplier debit notes ZDB (lib/ledger/notes.ts, components/note-ui.tsx); reverse charge and imports; VAT 201 page, filing with lock and settlement, payment, undo (migration 0058, lib/tax/vat201.ts, lib/ledger/vat.ts, accounts/vat); FTA Audit File (lib/tax/faf.ts); tax invoice checks report
- [x] [2026-11-07] Sales returns: New credit note and New debit note on the lists and the + New menu (customer or supplier, then invoice or bill, then the note screen); return date with a 14-day warning and a tax invoice check; refunds of advances both ways, ZRF, with void, print and report (migration 0059, lib/refunds-data.ts, note-actions.ts)
- [x] [2026-11-08] Accounts UI pass: popups always show current figures (reset on open, voucher screen re-reads on focus), no sideways jump between pages (scrollbar-gutter), search box and click-anywhere rows on the lists, loading placeholder, phone totals rows, full names on hover, ledger detail no longer repeats itself
- [ ] Accountant to confirm before a real filing: VAT 201 boxes and FAF layout (taken from published guides, the FTA's own PDFs could not be read); VAT on customer advances; no-VAT invoices treated as zero-rated
- [ ] E-invoicing (Peppol PINT AE through an Accredited Service Provider): below AED 50M revenue, appoint a provider by 31 Mar 2027 and go live 1 Jul 2027. Plan as its own phase
- [ ] A5 Banking: bank & cash page, money in/out and transfers, multi-invoice receipts and advances, statement import, matching rules, reconciliation, USD bills with FX gain/loss
- [ ] A6 Month-end checklist, lock date, year-end close, overdue invoice/bill alerts (12.5)
- [ ] T Multi-tenancy on (non-owner DB role + FORCE RLS, settings/brand per org, members, org switcher); G India GST adapter; L1–L5 stock, fixed assets, budgets, corporate tax, UAE e-invoicing

## Phase 19: Sales routine, My Day, team KPIs, Outreach (plan: ~/.claude/plans/ok-as-you-are-robust-journal-of-a28cc370-d142-4783-92db-e226a034c0ac.md)
Owner 2026-11-24: salesmen sit idle, home only reports, follow-ups slip, no daily visibility. Decisions: merge Prospecting + Newsletter into Outreach; firm routine (EOD report needed to punch out); team default targets + per-person override; weekly newsletter.
- [x] [2026-11-24] R.1 Call outcomes + one follow-up place: activities.outcome / contact_id, prospect_activities.outcome (migration 0067); outcome chips (required for a call), next-step chips (In 2 hours / Tomorrow / In 2 days / Next week / date, working days only, lib/next-step.ts, components/quick-log.tsx); contact on an open deal must set deals.follow_up_at unless a later one exists or the outcome ends it; no more "Follow up:" tasks; CRM overdue list and deal "next due" read follow_up_at; MCP add_note takes outcome. Local demo data: scripts/demo-sales.ts (localhost only, --remove)
- [x] [2026-11-24] R.2 My Day home: salesmen open on My day, admins on Overview, a toggle for both (?view=day|overview). Now-line from the routine blocks (lib/routine.ts), target strip with pace colours (default targets until R.3), one To-do list (lib/my-day.ts): overdue / today follow-ups, new leads, quotes with no answer 2+ days, deals with no next step, call list = prospects owned by the user not called in 14 days. Inline Log (deal: type, outcome, next step; prospect: outcome, not interested = disqualified), Later = move follow-up with a reason noted on the timeline (crm moveFollowUp, home my-day-actions logProspectCall)
- [x] [2026-11-24] R.3 Targets + start/end of day + nudges: team targets in Admin › Settings › Sales targets (setting sales_targets), per person in Admin › Users › Sales routine (users.sales_targets jsonb; off = not on the routine). On the routine = sales role + CRM app (lib/routine-data.ts). Punch-in shows a Plan your day sheet; punch-out needs the end-of-day report first (daily_reports, migration 0068): counts filled in, leftovers moved to the next working morning, a note, why when a daily target was missed. Nudge rules idle_while_punched_in (1.5 work h), day_behind_target (calls under 30%/60% at a third/two thirds of the day), no_eod_report (admins, next morning). Reports listed on the user page. Not done: bell clean-up (old alerts collapsing into My Day).
- [x] [2026-11-24] R.3b Check-ins (owner asked: the system should ask each salesman what they have done, with a ring or voice): every 2 working hours while punched in (setting checkin_minutes, Admin › Settings › Sales targets; 0 = off), doorbell + browser voice ("Mohammed, quick check-in. What have you done since 10:00?") + desktop notification when the tab is hidden; window shows what the portal counted, tick boxes + one line. Rings 3 times 5 min apart (one tab via Web Locks); unanswered 15 min = missed (worker, check_ins table, migration 0069), rule checkin_missed tells admins; late answers still saved. Listed on Admin › Users › Sales routine and counted in the end-of-day report. Works while the portal is open (phone app closed = needs Web Push, not built).
- [x] [2026-11-24] R.4 Team Today: CRM › Team (/crm/team, admins and All data users, nav group need seesAll) with Today / This week / This month. Today: in/out, last activity (amber after 90 min idle), calls and prospects against target, messages, leads, quotes, overdue follow-ups, check-ins, end-of-day report. Week/month: days in, calls a day, talked %, prospects, leads, quotes, won (deal owner), check-ins, reports, calls-per-day chart. Name click = /crm/team/[id]?day= minute-by-minute timeline (punches, deal entries, cold calls, quotes, check-ins, report). Evening team-day email + bell line to admins 30 min after work ends (sendTeamDay in digest.ts, setting notify_team_day). Queries in lib/sales-kpis.ts.
- [x] [2026-11-24] R.5 Outreach: Prospecting renamed Outreach (app key stays prospecting, sales role gets it by default; migration 0070 adds it to custom app lists with crm/newsletter); Newsletter has no tile (AppDef.inside) and opens inside Outreach (same shell, tabs). Sidebar: Overview (full), Prospects, Call mode, Replies (badge), Campaigns (tabs: Cold email, To approve, Follow-up steps, Newsletters, Mailing lists, Templates), Settings (tabs: Mailboxes and AI, Industries, Sources, Do not contact). Salesmen: own + unassigned prospects only, touching an unassigned one claims it (lib/prospecting/access.ts); campaigns/newsletters/import/setup/delete/owner change admins + All data only. Call mode (/prospecting/calls), Replies (/prospecting/replies) with the reply text (sender keeps the new part via replySnippet) and Make it a lead (work-actions convertToLead → crm createDeal, prospect converted, open emails stopped). Plain words: Industry, Follow-up steps, To approve, Hot/Warm/Cold. Not done: one "New campaign" question (each tab keeps its own New button).
- [x] [2026-11-25] R.6 zeronixtech.com/connect: every cold email ends with "Tell us what you need, or get our weekly offers: zeronixtech.com/connect?r=…" (signed prospect token, lib/connect-token.ts); /connect (website, noindex, dynamic) is the quote form pre-filled via portal GET /api/site/connect. The unticked weekly-news box is on /quote, /contact and /connect (QuoteForm); ticked → newsletter list "Website subscribers" with time/page/IP (blocked addresses stay unsubscribed). A /connect answer moves the prospect to Replied with what they wrote and stops its emails (lib/website/connect.ts). No migration. Not in newsletters (recipients already subscribed).

## Phase 20: Strategy app, founders only (plan: ~/.claude/plans/pasted-content-id-4e1c-zeroni-humming-sunbeam-of-2d7b94e5-54fa-4cd0-9ead-b601e4ea0881.md, notes: STRATEGY.md)
Owner 2026-12-03: one private place for Vision 2027, plan against execution. Decisions: founders' dashboard first; admins only; Zeronix only (never SaaS); own strategy_* tables so nothing shows to staff; Eazytime numbers later from Zeronix Accounts invoices.
- [x] [2026-12-03] S.1 Founders' dashboard: migration 0076_strategy (8 tables, org RLS), app tile `strategy` (AppDef adminOnly + zeronixOnly, not grantable, /strategy in ZERONIX_ONLY_PATHS). Overview (execution %, focus, overdue, blocked, vacant, per pillar, per founder, off-track this week, KPIs "Not measured"), Plans (Tree / List / Board / Months, filters, new / clone / start / archive), item page (status with reasons, focus quarter, comments, history), weekly on/off-track check-in, ideas inbox (private = author only; accept / reject / convert), Goals & KPIs (lead / lag), Settings (16 types, focus limit). Progress rules in lib/strategy/progress.ts, tests/strategy-progress.test.ts.
- [x] [2026-12-03] S.2 Plan import (/strategy/import): paste or pick the schema 1.0 file, map roles to founders or Vacant, optional month-end due dates, Check (runs the real import in a rolled-back transaction) then Apply. Everything comes in as a draft; re-import matches on plan_key / file ids, keeps items edited in the app. tests/strategy-import-db.test.ts. Vision 2027 seed imported on the local DB (all roles vacant).
- [ ] S.3 Phase 2: weekly leadership meeting page, KPI values by hand, plan baseline + revisions, evidence files
- [x] [2026-12-03] S.4 Founder switch (users.is_founder, migration 0077_founder): Admin › Users apps menu + Add user, Zeronix only; opens Strategy on top of the role. Business pulse (/strategy/pulse): 12 months of sales/profit/cash, money owed both ways, sales engine, lead sources, next month's forecast with its parts, what to push vs the monthly target, chase lists, Eazytime (billed yearly). Live KPI values on Overview and Goals & KPIs. Monthly snapshots (0078_strategy_snapshots, worker every 3 h) + forecast vs actual. Claude connector tool business_pulse (founders only). Tests: strategy-forecast, apps, mcp.
- [x] [2026-12-03] S.7 Made minimal (owner: "if anyone not using it, why waste time"): three pages, Pulse (/strategy, with plan strip + Goals & KPIs), Plan (/strategy/plan: tiles, founders, focus + weekly check-in, tree, notes) and Settings (target, plans + import, KPIs, focus, types), plus How it works (/strategy/help, plain words). Overview, plans list, List/Board/Months, check-in, inbox and KPI pages removed; no data removed.
- [x] [2026-12-03] S.8 Made simple (owner brief): plan › task › subtask only (migration 0079_strategy_simple converts old rows, archives objectives and the 5th level, nothing deleted). Plans dashboard (tiles, plan cards with progress bars, upcoming deadlines, founder progress, completed per month, completion by plan), plan page, task page (subtask checklist, review, evidence, attachments in strategy_files, comments, history), My tasks with filters, Pulse moved to /strategy/pulse, 12-category template library, task done when all subtasks are, reviewer confirmation. Import maps the 12 pillars into 6 plans, 30 initiatives + 5 observations into 35 tasks, interim owners for FIN/MKT (STR), TECH (SW), S1/S2 (COM).
- [ ] S.5 Before merging dev into saas: renumber 0076_strategy, 0077_founder, 0078_strategy_snapshots and 0079_strategy_simple after saas's 0079 (the app stays off there: zeronixOnly)
- [ ] S.6 In production: tick Founder for Nabeel (4) and Noushad (6), set the monthly sales target, import the Vision 2027 file with STR=2, COM=4, SW=6, FIN=2, MKT=2, TECH=6, S1=4, S2=4

## Phase 21: SEO app, one project per website (plan: ~/.claude/plans/https-github-com-every-app-ope-rustling-snowglobe-of-a8800bb2-60eb-4c18-ae81-ec36f083668f.md)
- [x] SEO.1 [2026-12-19] The SEO app at /seo: Website › SEO moved in, zeronixtech.com is the first project, Add project, project settings, shared Google and DataForSEO logins (site migration 0021)
- [x] SEO.2 [2026-12-19] Backlinks (every link, linking sites, link texts, our linked pages, new and lost, filters, export, Ahrefs and Search Console import, weekly refresh), Look up a site and Keyword research, answers kept 7 days (site migration 0022). Built against DataForSEO's documented answers with sample data; the first real reads are still to be checked on the live server
- [x] SEO.2b [2026-12-19] DataForSEO spending guard (daily limit, price question, same question paid once, 200 requests an hour, where the money went), free sources (Google AI Overviews and AI Mode from Search Console, visits from AI assistants, Bing links and searches), and the Guide (site migration 0023)
- [ ] SEO.3 Google Analytics and Clarity per project
- [ ] SEO.4 SEO tools in the Claude connector, saved reports, Ask Claude
- [ ] SEO.5 Alerts in the bell

## Later
- [ ] L.2 / L.3 moved to Phase 16 (Prospecting)
- [ ] L.4 Link emails to contacts/deals automatically and log them as activities; create a task from an email
- [ ] L.5 Admin-editable knowledge and quotes
