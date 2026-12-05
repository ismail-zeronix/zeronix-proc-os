import "server-only";
import { and, asc, eq, inArray, isNull, lte, or } from "drizzle-orm";
import nodemailer from "nodemailer";
import { db, schema } from "@/db";
import { decryptSecret } from "@/lib/crypto";
import { mailServer } from "@/lib/mail/config";
import { getSetting } from "@/lib/settings";
import { notify } from "./index";
import { dueText, PRIORITY_LABEL, PRIORITY_RANK, type Priority } from "./types";

/**
 * The morning emails, once a working day at the start of work:
 * - every person with open alerts gets "Your day" (critical and high first, everything linked to the portal);
 * - every admin gets the "Team summary": open critical and high alerts per person (the escalation the owner chose
 *   instead of live alerts to admins), as an email and as a line in their bell.
 * Emails go from the mailbox picked in Admin › Settings › Notifications; with none picked only the bell line is made.
 */

const n = schema.notifications;
const portal = () => (process.env.PORTAL_URL || "https://zeronixos.online").replace(/\/$/, "");
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const COLOR: Record<Priority, string> = { critical: "#dc2626", high: "#ea580c", normal: "#0284c7", info: "#6b7280" };

interface OpenLine {
  userId: number;
  priority: Priority;
  title: string;
  body: string;
  link: string;
  dueAt: Date | null;
}

async function openLines(): Promise<OpenLine[]> {
  const now = new Date();
  const rows = await db
    .select({ userId: n.userId, priority: n.priority, title: n.title, body: n.body, link: n.link, dueAt: n.dueAt })
    .from(n)
    .innerJoin(schema.users, eq(schema.users.id, n.userId))
    .where(and(isNull(n.resolvedAt), inArray(n.kind, ["system", "assign"]), or(isNull(n.snoozedUntil), lte(n.snoozedUntil, now)), eq(schema.users.isActive, true)))
    .orderBy(asc(n.createdAt));
  return rows.sort((a, b) => PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority]);
}

function lineHtml(l: OpenLine, who?: string): string {
  const due = l.dueAt ? dueText(l.dueAt.toISOString()) : "";
  const sub = [who, due, l.body].filter(Boolean).map((s) => esc(String(s))).join(" · ");
  return `<tr><td style="padding:6px 0;vertical-align:top"><span style="display:inline-block;min-width:58px;font-size:11px;font-weight:bold;color:${COLOR[l.priority]}">${PRIORITY_LABEL[l.priority].toUpperCase()}</span></td>
<td style="padding:6px 0"><a href="${portal()}${esc(l.link || "/notifications")}" style="color:#111827;font-weight:bold;text-decoration:none">${esc(l.title)}</a>${sub ? `<div style="color:#6b7280;font-size:12px">${sub}</div>` : ""}</td></tr>`;
}

function page(heading: string, intro: string, rows: string): string {
  return `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#111827;max-width:640px">
<h2 style="font-size:18px;margin:0 0 4px">${esc(heading)}</h2><p style="color:#6b7280;margin:0 0 12px">${esc(intro)}</p>
<table style="border-collapse:collapse;width:100%">${rows}</table>
<p style="margin-top:16px"><a href="${portal()}/notifications" style="color:#0284c7">Open all notifications</a></p>
<p style="color:#9ca3af;font-size:11px">Sent by the Zeronix portal each working morning.</p></div>`;
}

/** The mailbox that sends digests, or null when none is picked or it cannot be used. */
async function sender(): Promise<{ login: string; pass: string } | null> {
  const id = Number(await getSetting("notify_digest_from"));
  if (!Number.isInteger(id) || id <= 0) return null;
  const [acc] = await db.select().from(schema.mailAccounts).where(eq(schema.mailAccounts.id, id));
  if (!acc?.enabled) return null;
  try {
    return { login: acc.imapUser, pass: decryptSecret(acc.passwordEnc) };
  } catch {
    return null;
  }
}

/** Sends the morning digests and the admin team summary. Returns how many emails went out. */
export async function sendDigests(day: string): Promise<{ emails: number; summaries: number }> {
  const [lines, users, from] = await Promise.all([
    openLines(),
    db.select({ id: schema.users.id, name: schema.users.name, email: schema.users.email, role: schema.users.role }).from(schema.users).where(eq(schema.users.isActive, true)),
    sender(),
  ]);
  const name = (id: number) => users.find((u) => u.id === id)?.name ?? "?";
  const { smtpHost, smtpPort } = mailServer();
  const transport = from
    ? nodemailer.createTransport({ host: smtpHost, port: smtpPort, secure: smtpPort === 465, auth: { user: from.login, pass: from.pass }, connectionTimeout: 20_000, socketTimeout: 60_000 })
    : null;
  let emails = 0;
  const send = async (to: string, subject: string, html: string) => {
    if (!transport || !from || !to.includes("@")) return;
    try {
      await transport.sendMail({ from: { name: "Zeronix portal", address: from.login }, to, subject, html });
      emails++;
    } catch (e) {
      console.error(`[notify] digest to ${to} failed:`, (e as Error).message);
    }
  };

  try {
    // each person's own day
    for (const u of users) {
      const mine = lines.filter((l) => l.userId === u.id).slice(0, 40);
      if (!mine.length) continue;
      const urgent = mine.filter((l) => l.priority === "critical" || l.priority === "high").length;
      await send(
        u.email,
        urgent ? `Your day: ${urgent} need${urgent === 1 ? "s" : ""} you first` : `Your day: ${mine.length} open item${mine.length === 1 ? "" : "s"}`,
        page(`Good morning, ${u.name.split(" ")[0]}`, `${mine.length} open item${mine.length === 1 ? "" : "s"} in your portal, most urgent first.`, mine.map((l) => lineHtml(l)).join("")),
      );
    }

    // the admins' team summary: what is critical or high across everyone else
    const team = lines.filter((l) => (l.priority === "critical" || l.priority === "high") && users.find((u) => u.id === l.userId)?.role !== "admin");
    const admins = users.filter((u) => u.role === "admin");
    if (team.length && admins.length) {
      const critical = team.filter((l) => l.priority === "critical").length;
      const people = [...new Set(team.map((l) => l.userId))];
      const rows = people
        .sort((a, b) => team.filter((l) => l.userId === b).length - team.filter((l) => l.userId === a).length)
        .map((p) => `<tr><td colspan="2" style="padding:10px 0 2px;font-weight:bold;border-bottom:1px solid #e5e7eb">${esc(name(p))}</td></tr>${team.filter((l) => l.userId === p).slice(0, 15).map((l) => lineHtml(l)).join("")}`)
        .join("");
      const title = `Team summary: ${critical} critical, ${team.length - critical} high across ${people.length} ${people.length === 1 ? "person" : "people"}`;
      for (const a of admins) await send(a.email, title, page("Team summary", "Open critical and high alerts per person this morning.", rows));
      await notify({
        userIds: admins.map((a) => a.id),
        kind: "digest",
        rule: "team_summary",
        priority: critical ? "high" : "normal",
        title,
        body: people.map((p) => `${name(p).split(" ")[0]} ${team.filter((l) => l.userId === p).length}`).join(", "),
        link: "/notifications?view=team",
        key: `team_summary:${day}`,
      });
    }
    return { emails, summaries: team.length ? admins.length : 0 };
  } finally {
    transport?.close();
  }
}

/** For admins: everyone's open critical and high alerts (the team view on the Notifications page). */
export async function teamOpen() {
  const now = new Date();
  return db
    .select({ id: n.id, userName: schema.users.name, priority: n.priority, title: n.title, body: n.body, link: n.link, dueAt: n.dueAt, createdAt: n.createdAt, rule: n.rule })
    .from(n)
    .innerJoin(schema.users, eq(schema.users.id, n.userId))
    .where(and(isNull(n.resolvedAt), inArray(n.priority, ["critical", "high"]), inArray(n.kind, ["system", "assign"]), or(isNull(n.snoozedUntil), lte(n.snoozedUntil, now)), eq(schema.users.isActive, true)))
    .orderBy(asc(schema.users.name), asc(n.createdAt))
    .limit(500);
}

/**
 * The evening "team day" email to the admins (Phase 4 of the sales routine): one block per salesman with the day's
 * numbers against target, check-ins, and their end-of-day report (or that there was none). Also a line in the admins'
 * bell linking to CRM › Team. Without a digest mailbox only the bell line is made.
 */
export async function sendTeamDay(day: string): Promise<{ emails: number; people: number }> {
  const { teamToday } = await import("@/lib/sales-kpis");
  const { dealsWorked, feedPeople } = await import("@/lib/crm-feed");
  const { quietDays } = await import("@/lib/crm-quiet");
  const [rows, admins, from, worked0, people] = await Promise.all([
    teamToday(),
    db.select({ id: schema.users.id, email: schema.users.email }).from(schema.users).where(and(eq(schema.users.isActive, true), eq(schema.users.role, "admin"))),
    sender(),
    dealsWorked(day, day),
    quietDays().then((q) => feedPeople({ from: day, to: day }, q)),
  ]);
  if (!rows.length || !admins.length) return { emails: 0, people: 0 };
  const DID: Record<string, string> = { call: "call", whatsapp: "WhatsApp", email: "email", meeting: "meeting", note: "note", stage: "stage moved", change: "edited", created: "added" };
  // what each person actually did, deal by deal (CRM › Activity has the full text)
  const dealList = (userId: number) => {
    const list = worked0.get(userId) ?? [];
    if (!list.length) return `<div style="margin-top:4px;color:#b45309;font-size:12px">No deal worked on today.</div>`;
    const shown = list
      .slice(0, 8)
      .map((d) => `<li><a href="${portal()}/crm/deals/${d.dealId}" style="color:#111827">${esc(d.title)}</a> <span style="color:#6b7280">(${d.did.map((t) => DID[t] ?? t).join(", ")})</span></li>`)
      .join("");
    return `<div style="margin-top:4px;font-size:12px">Deals worked (${list.length}):<ul style="margin:2px 0 0 16px;padding:0">${shown}</ul>${list.length > 8 ? `<div style="color:#6b7280">and ${list.length - 8} more</div>` : ""}</div>`;
  };
  const attention = (userId: number) => {
    const p = people.find((x) => x.userId === userId);
    return p?.attention ? `<div style="font-size:12px;color:#b91c1c">${p.attention} open deals need attention (${p.noStep} with no next step)</div>` : "";
  };
  const hm = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString("en-GB", { timeZone: "Asia/Dubai", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }) : "-");
  const amber = (bad: boolean, s: string) => (bad ? `<span style="color:#b45309">${s}</span>` : s);
  const worked = rows.filter((r) => r.status !== "away");
  const reports = worked.filter((r) => r.report).length;
  const calls = rows.reduce((n, r) => n + r.calls, 0);
  const block = rows
    .map((r) => {
      const head = `<tr><td colspan="2" style="padding:12px 0 2px;font-weight:bold;border-bottom:1px solid #e5e7eb">${esc(r.name)} <span style="font-weight:normal;color:#6b7280;font-size:12px">${
        r.status === "away" ? "not in today" : `${hm(r.firstIn)}–${r.status === "in" ? "still in" : hm(r.lastOut)}`
      }</span></td></tr>`;
      if (r.status === "away") return head;
      const nums = [
        amber(r.calls < r.targets.callsDay, `${r.calls}/${r.targets.callsDay} calls`) + ` (${r.reached} talked)`,
        `${r.messages} messages, ${r.meetings} meetings`,
        amber(r.prospectsAdded < r.targets.prospectsDay, `${r.prospectsAdded}/${r.targets.prospectsDay} new prospects`),
        `${r.leads} leads, ${r.quotesSent} quotes sent`,
        r.overdue ? amber(true, `${r.overdue} follow-ups overdue`) : "no follow-ups overdue",
        r.checkIns.answered + r.checkIns.missed ? `check-ins ${r.checkIns.answered} answered${r.checkIns.missed ? amber(true, `, ${r.checkIns.missed} missed`) : ""}` : "",
      ]
        .filter(Boolean)
        .join(" · ");
      const report = r.report
        ? `<div style="margin-top:4px">${esc(r.report.note).replace(/\n/g, "<br>")}</div>${r.report.behindReason ? `<div style="color:#b45309;font-size:12px">Behind: ${esc(r.report.behindReason)}</div>` : ""}`
        : `<div style="margin-top:4px;color:#b45309">No end-of-day report.</div>`;
      return `${head}<tr><td colspan="2" style="padding:4px 0;font-size:13px">${nums}${report}${dealList(r.id)}${attention(r.id)}<div style="font-size:12px"><a href="${portal()}/crm/activity?user=${r.id}&day=${day}" style="color:#0284c7">What they did</a> · <a href="${portal()}/crm/team/${r.id}?day=${day}" style="color:#0284c7">Their day, minute by minute</a></div></td></tr>`;
    })
    .join("");
  const title = `Team day: ${calls} calls, ${reports} of ${worked.length} reports`;
  let emails = 0;
  if (from) {
    const { smtpHost, smtpPort } = mailServer();
    const transport = nodemailer.createTransport({ host: smtpHost, port: smtpPort, secure: smtpPort === 465, auth: { user: from.login, pass: from.pass }, connectionTimeout: 20_000, socketTimeout: 60_000 });
    try {
      const html = page("Your sales team today", `${worked.length} of ${rows.length} came in. Open CRM › Team for the live view.`, block).replace(
        `${portal()}/notifications" style="color:#0284c7">Open all notifications`,
        `${portal()}/crm/team" style="color:#0284c7">Open CRM › Team`,
      ).replace("each working morning", "each working evening");
      for (const a of admins) {
        if (!a.email.includes("@")) continue;
        try {
          await transport.sendMail({ from: { name: "Zeronix portal", address: from.login }, to: a.email, subject: title, html });
          emails++;
        } catch (e) {
          console.error(`[notify] team day to ${a.email} failed:`, (e as Error).message);
        }
      }
    } finally {
      transport.close();
    }
  }
  await notify({
    userIds: admins.map((a) => a.id),
    kind: "digest",
    rule: "team_day",
    priority: worked.length > reports ? "normal" : "info",
    title,
    body: rows.map((r) => `${r.name.split(" ")[0]} ${r.status === "away" ? "away" : `${r.calls} calls${r.report ? "" : ", no report"}`}`).join(" · "),
    link: "/crm/team",
    key: `team_day:${day}`,
  });
  return { emails, people: rows.length };
}
